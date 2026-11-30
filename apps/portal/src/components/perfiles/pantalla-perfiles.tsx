"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { useEnvioFormulario } from "@/components/catalogo/use-envio-formulario";
import { ListaPermisos } from "@/components/permisos/lista-permisos";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Campo, Entrada } from "@/components/ui/campo";
import { useConfirmar } from "@/components/ui/confirmar";
import { EncabezadoPantalla, Pantalla } from "@/components/ui/encabezado-pantalla";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { Ventana } from "@/components/ui/ventana";
import { mensajeDe } from "@/lib/api";
import { asignarPermisos, crearPerfil, darDeBajaPerfil, obtenerPerfiles, renombrarPerfil, type MatrizPerfiles, type Perfil } from "@/lib/perfiles";
import { estadoDe, seccionesDe, type SeccionPermisos } from "@/lib/permisos-agrupados";
import { cn } from "@/lib/utils";

const TITULO = "Perfiles y Permisos";
const DESCRIPCION = "Qué puede hacer cada perfil en el portal.";

export function PantallaPerfiles() {
  const { puede, cargando } = useAuth();
  // Sin el permiso ni se intenta el GET: la API respondería 403.
  if (cargando) return <EstadoPantalla titulo={TITULO} tipo="cargando" />;
  if (!puede("perfil.gestionar")) return <EstadoPantalla titulo={TITULO} tipo="sin-permiso" />;
  return <Perfiles />;
}

/** Con claves prendidas o apagadas, los permisos de un perfil. */
function aplicar(permisos: readonly string[], claves: readonly string[], habilitado: boolean): string[] {
  const s = new Set(permisos);
  for (const c of claves) {
    if (habilitado) s.add(c);
    else s.delete(c);
  }
  return [...s];
}

/** Un perfil a la vez: la lista a la izquierda y, a la derecha, lo que puede hacer. Se guarda al palomear. */
function Perfiles() {
  const [datos, setDatos] = useState<MatrizPerfiles | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [nombrando, setNombrando] = useState<"nuevo" | "renombrar" | null>(null);
  const { confirmar, ventana } = useConfirmar();
  // Los guardados van uno por uno: prender y apagar rápido no puede llegar al revés.
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  // Lo que el servidor confirmó de cada perfil: si un guardado falla, al vaciarse la cola se vuelve a esto.
  const confirmados = useRef(new Map<string, string[]>());
  const enCurso = useRef(0);
  const huboFalla = useRef(false);

  const cargar = useCallback(
    () =>
      // Después de lo que se esté guardando: una foto de antes pisaría lo recién palomeado.
      cola.current.then(obtenerPerfiles).then(
        (d) => {
          confirmados.current = new Map(d.perfiles.map((p) => [p.id, p.permisos]));
          setDatos(d);
          setError(null);
        },
        () => setError("No se pudieron cargar los perfiles."),
      ),
    [],
  );
  useEffect(() => {
    void cargar();
  }, [cargar]);

  const secciones = useMemo(() => (datos ? seccionesDe(datos.permisos) : []), [datos]);

  // Con la lista ya a la vista, una recarga que falla no la quita (sale el aviso arriba).
  if (error && !datos) {
    return (
      <Pantalla>
        <EncabezadoPantalla titulo={TITULO} descripcion={DESCRIPCION} />
        <Aviso tono="error">{error}</Aviso>
      </Pantalla>
    );
  }
  if (!datos) return <EstadoPantalla titulo={TITULO} tipo="cargando" />;

  // El maestro no se configura: se abre en el primero que sí.
  const perfil = datos.perfiles.find((p) => p.id === elegidoId) ?? datos.perfiles.find((p) => !p.esMaestro) ?? datos.perfiles[0];

  function cambiarEn(id: string, claves: readonly string[], habilitado: boolean) {
    setDatos((d) => d && { ...d, perfiles: d.perfiles.map((p) => (p.id === id ? { ...p, permisos: aplicar(p.permisos, claves, habilitado) } : p)) });
  }

  async function alCambiar(p: Perfil, claves: string[], habilitado: boolean) {
    // Solo las que cambian.
    const cambian = claves.filter((c) => p.permisos.includes(c) !== habilitado);
    if (cambian.length === 0) return;
    setErrorGuardar(null);
    cambiarEn(p.id, cambian, habilitado);
    enCurso.current++;
    const guardado = cola.current.then(() => asignarPermisos(p.id, cambian, habilitado));
    cola.current = guardado.catch(() => {});
    try {
      await guardado;
      confirmados.current.set(p.id, aplicar(confirmados.current.get(p.id) ?? [], cambian, habilitado));
    } catch (err) {
      huboFalla.current = true;
      setErrorGuardar(`${p.nombre}: ${mensajeDe(err, "no se pudo guardar el cambio.")}`);
    } finally {
      enCurso.current--;
      if (enCurso.current === 0 && huboFalla.current) {
        // No se invierte cada falla (con varias seguidas quedaría al revés): se vuelve a lo confirmado
        // y se pregunta al servidor, por si guardó y solo se perdió la respuesta.
        huboFalla.current = false;
        setDatos((d) => d && { ...d, perfiles: d.perfiles.map((x) => ({ ...x, permisos: confirmados.current.get(x.id) ?? x.permisos })) });
        void cargar();
      }
    }
  }

  async function darDeBaja(p: Perfil) {
    const si = await confirmar({
      titulo: `¿Dar de baja el perfil "${p.nombre}"?`,
      descripcion: "Solo se puede si ningún usuario lo tiene.",
      confirmar: "Dar de baja",
    });
    if (!si) return;
    setErrorGuardar(null);
    try {
      await darDeBajaPerfil(p.id);
      setElegidoId(null);
      await cargar();
    } catch (err) {
      setErrorGuardar(mensajeDe(err, "No se pudo dar de baja el perfil."));
    }
  }

  function elegir(id: string) {
    setElegidoId(id);
    setErrorGuardar(null);
  }

  return (
    <Pantalla>
      <EncabezadoPantalla titulo={TITULO} descripcion={DESCRIPCION} />
      <div className="grid grid-cols-[13.5rem_minmax(0,1fr)] items-start gap-8">
        <nav aria-label="Perfiles" className="flex flex-col gap-0.5">
          {datos.perfiles.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={p.id === perfil?.id ? "true" : undefined}
              onClick={() => elegir(p.id)}
              className={cn(
                "rounded-[7px] px-3 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-sucursal",
                p.id === perfil?.id ? "bg-menu font-semibold" : "hover:bg-menu/60",
              )}
            >
              {p.nombre}
            </button>
          ))}
          <Button type="button" variant="outline" className="mt-3" onClick={() => setNombrando("nuevo")}>
            Nuevo perfil
          </Button>
        </nav>

        {perfil && (
          <section aria-label={perfil.nombre} className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-xl font-bold">{perfil.nombre}</h2>
                <p className="text-sm text-muted-foreground">
                  {perfil.esMaestro ? "Tiene todos los permisos; no se puede cambiar." : cuenta(secciones, perfil)}
                </p>
              </div>
              {!perfil.esMaestro && (
                <div className="flex gap-1">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setNombrando("renombrar")}>
                    Cambiar nombre
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => void darDeBaja(perfil)}>
                    Dar de baja
                  </Button>
                </div>
              )}
            </div>
            {error && <Aviso tono="error">{error}</Aviso>}
            {errorGuardar && <Aviso tono="error">{errorGuardar}</Aviso>}
            <ListaPermisos
              key={perfil.id}
              secciones={secciones}
              tiene={new Set(perfil.permisos)}
              disabled={perfil.esMaestro}
              onCambiar={(claves, habilitado) => void alCambiar(perfil, claves, habilitado)}
            />
          </section>
        )}
      </div>

      <Ventana
        abierta={nombrando !== null}
        alCerrar={() => setNombrando(null)}
        titulo={nombrando === "renombrar" ? `Cambiar nombre de ${perfil?.nombre ?? ""}` : "Nuevo perfil"}
      >
        {nombrando && (
          <FormularioNombre
            inicial={nombrando === "renombrar" ? (perfil?.nombre ?? "") : ""}
            guardar={(nombre) => (nombrando === "renombrar" && perfil ? renombrarPerfil(perfil.id, nombre) : crearPerfil(nombre))}
            alGuardar={(p) => {
              setNombrando(null);
              elegir(p.id);
              void cargar();
            }}
            alCancelar={() => setNombrando(null)}
          />
        )}
      </Ventana>
      {ventana}
    </Pantalla>
  );
}

function cuenta(secciones: readonly SeccionPermisos[], p: Perfil): string {
  const tiene = new Set(p.permisos);
  const todos = secciones.flatMap((s) => s.permisos);
  return `${todos.filter((x) => estadoDe(x, tiene) === "si").length} de ${todos.length} permisos`;
}

function FormularioNombre({
  inicial,
  guardar,
  alGuardar,
  alCancelar,
}: {
  inicial: string;
  guardar: (nombre: string) => Promise<{ id: string; nombre: string }>;
  alGuardar: (p: { id: string; nombre: string }) => void;
  alCancelar: () => void;
}) {
  const [nombre, setNombre] = useState(inicial);
  const { enviando, error, enviar } = useEnvioFormulario("No se pudo guardar el perfil.");

  async function alEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    let guardado: { id: string; nombre: string } | null = null;
    await enviar(
      async () => {
        guardado = await guardar(nombre.trim());
      },
      () => {
        if (guardado) alGuardar(guardado);
      },
    );
  }

  return (
    <form onSubmit={alEnviar} className="flex flex-col gap-4">
      <Campo id="nombre-perfil" etiqueta="Nombre" error={error}>
        <Entrada required maxLength={80} disabled={enviando} value={nombre} onChange={(e) => setNombre(e.target.value)} />
      </Campo>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={enviando} onClick={alCancelar}>
          Cancelar
        </Button>
        <Button type="submit" disabled={enviando || nombre.trim() === ""}>
          {enviando ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
