"use client";

import { useEffect, useRef, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Button } from "@/components/ui/button";
import { Entrada, Lista } from "@/components/ui/campo";
import { useConfirmar } from "@/components/ui/confirmar";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { CajaTabla, Fila, FilaVacia, Tabla, Td, Th } from "@/components/ui/tabla";
import { mensajeDe } from "@/lib/api";
import { diaAnterior } from "@/lib/fechas";
import { diaEscrito, formatearDiaCorto } from "@/lib/formato";
import {
  eliminarRegistroVehiculo,
  guardarKilometraje,
  guardarMantenimiento,
  kmTexto,
  leerKm,
  listarKilometrajes,
  listarMantenimientos,
  MAX_COMENTARIO_MANTENIMIENTO,
  MAX_NOMBRE_QUIEN,
  quienEscrito,
  recorridos,
  TIPOS_VEHICULO,
  ultimoKm,
  type RegistroKilometraje,
  type RegistroMantenimiento,
  type RegistrosDelDia,
  type RespuestaUltimoKm,
  type TipoVehiculo,
} from "@/lib/procesos-vehiculos";
import type { Vehiculo } from "@/lib/vehiculos";
import type { Vendedor } from "@/lib/vendedores";
import { hoyEnTijuana } from "@/lib/ventas";
import { cn } from "@/lib/utils";
import { ACCION, fraseDia } from "./lista-procesos";

type Registro = RegistroKilometraje | RegistroMantenimiento;
const esKm = (r: Registro): r is RegistroKilometraje => "kmInicial" in r;

/** Valor del desplegable "Quién" que abre el campo para escribir el nombre. */
const OTRO = "otro";

const quienDe = (r: Registro): string => r.vendedor?.nombre ?? r.nombre ?? "";

/**
 * Kilometraje y Mantenimiento de Vehículos en Procesos (pieza 2, PR B): no son de un cliente; la
 * captura arriba y la lista del día abajo, con el acomodo de las demás pestañas. El día vive aquí
 * para que guardar o cancelar una corrección lo conserve.
 */
export function PestanaVehiculos({
  tipo,
  sucursal,
  vehiculos,
  vendedores,
  onSucio,
  soltarCaptura,
}: {
  tipo: TipoVehiculo;
  sucursal: string;
  /** Los de la sucursal, activos o no (aquí se filtran). */
  vehiculos: Vehiculo[];
  vendedores: Vendedor[];
  onSucio: (sucio: boolean) => void;
  /** Pregunta antes de perder lo escrito; `true` = se puede soltar. */
  soltarCaptura: () => Promise<boolean>;
}) {
  const info = TIPOS_VEHICULO.find((t) => t.tipo === tipo)!;
  const hoy = hoyEnTijuana();
  const [fecha, setFecha] = useState(hoy);
  const [editando, setEditando] = useState<Registro | null>(null);
  const [captura, setCaptura] = useState(0);
  const [version, setVersion] = useState(0);
  const [datos, setDatos] = useState<RegistrosDelDia<Registro> | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const ultima = useRef(0);
  const { confirmar, ventana } = useConfirmar();

  useEffect(() => {
    const esta = ++ultima.current;
    setCargando(true);
    const pedir: Promise<RegistrosDelDia<Registro>> =
      tipo === "kilometraje" ? listarKilometrajes(fecha, sucursal) : listarMantenimientos(fecha, sucursal);
    pedir
      .then((r) => {
        if (esta !== ultima.current) return;
        setDatos(r);
        setError(null);
      })
      .catch((err: unknown) => {
        if (esta !== ultima.current) return;
        setDatos(null);
        setError(mensajeDe(err, "No se pudo cargar la lista del día."));
      })
      .finally(() => {
        if (esta === ultima.current) setCargando(false);
      });
  }, [tipo, fecha, sucursal, version]);

  function terminar() {
    setEditando(null);
    setCaptura((c) => c + 1);
  }

  async function editar(r: Registro) {
    if (editando?.id === r.id) return;
    if (!(await soltarCaptura())) return;
    setEditando(r);
    setFecha(r.fecha);
  }

  async function eliminar(r: Registro) {
    const si = await confirmar({
      titulo: "¿Eliminar este registro?",
      descripcion: `Se da de baja el registro de ${info.etiqueta.toLowerCase()} de las ${r.hora} (${r.vehiculo.nombre}). No se puede deshacer.`,
      confirmar: "Eliminar",
    });
    if (!si) return;
    setErrorAccion(null);
    try {
      await eliminarRegistroVehiculo(tipo, r.id);
      if (editando?.id === r.id) terminar();
    } catch (err) {
      setErrorAccion(mensajeDe(err, "No se pudo eliminar el registro."));
    }
    setVersion((v) => v + 1);
  }

  const registros = datos?.registros ?? [];
  const km = tipo === "kilometraje";

  return (
    <div className="flex flex-col gap-6">
      <CapturaVehiculo
        key={editando ? `editar-${editando.id}` : `nueva-${captura}`}
        tipo={tipo}
        guardarTexto={info.guardar}
        sucursal={sucursal}
        hoy={hoy}
        fecha={fecha}
        onFecha={setFecha}
        vehiculos={vehiculos}
        vendedores={vendedores}
        nombres={datos?.nombres ?? []}
        editando={editando}
        version={version}
        onCancelar={terminar}
        onGuardado={() => {
          terminar();
          setVersion((v) => v + 1);
        }}
        onSucio={onSucio}
      />
      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold">{`${info.plural} ${fraseDia(fecha, hoy)}`}</h2>
        {error && <Aviso tono="error">{error}</Aviso>}
        {errorAccion && <Aviso tono="error">{errorAccion}</Aviso>}
        {cargando && !datos && <EstadoPantalla tipo="cargando" />}
        {datos && (
          <CajaTabla className={cargando ? "opacity-60" : undefined}>
            <Tabla aria-label={`${info.plural} del día`} className="table-fixed">
              <colgroup>
                <col className="w-20" />
                <col className="w-48" />
                <col className={km ? undefined : "w-44"} />
                {km ? (
                  <>
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-28" />
                  </>
                ) : (
                  <col />
                )}
                <col className="w-36" />
                <col className="w-32" />
              </colgroup>
              <thead>
                <tr>
                  <Th>Hora</Th>
                  <Th>Vehículo</Th>
                  <Th>Quién</Th>
                  {km ? (
                    <>
                      <Th alinear="derecha">Km inicial</Th>
                      <Th alinear="derecha">Km final</Th>
                      <Th alinear="derecha">Recorridos</Th>
                    </>
                  ) : (
                    <Th>Comentario</Th>
                  )}
                  <Th>Capturó</Th>
                  <Th>
                    <span className="sr-only">Acciones</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {registros.length === 0 ? (
                  <FilaVacia columnas={km ? 8 : 6}>No hay registros ese día.</FilaVacia>
                ) : (
                  registros.map((r) => (
                    <Fila key={r.id} className={editando?.id === r.id ? "bg-info-soft/40 align-middle" : "align-middle"}>
                      <Td>{r.hora}</Td>
                      <Td className="truncate" title={r.vehiculo.nombre}>
                        {r.vehiculo.nombre}
                      </Td>
                      <Td className="truncate" title={quienDe(r)}>
                        {quienDe(r)}
                      </Td>
                      {esKm(r) ? (
                        <>
                          <Td alinear="derecha">{kmTexto(r.kmInicial)}</Td>
                          <Td alinear="derecha">{kmTexto(r.kmFinal)}</Td>
                          <Td alinear="derecha">{kmTexto(recorridos(r.kmInicial, r.kmFinal))}</Td>
                        </>
                      ) : (
                        <Td className="break-words">{r.comentario}</Td>
                      )}
                      <Td className="truncate" title={r.capturo}>
                        {r.capturo}
                      </Td>
                      <Td alinear="derecha">
                        <span className="whitespace-nowrap text-muted-foreground">
                          <button type="button" className={ACCION} onClick={() => void editar(r)}>
                            Editar
                          </button>
                          {" · "}
                          <button type="button" className={ACCION} onClick={() => void eliminar(r)}>
                            Eliminar
                          </button>
                        </span>
                      </Td>
                    </Fila>
                  ))
                )}
              </tbody>
            </Tabla>
          </CajaTabla>
        )}
      </section>
      {ventana}
    </div>
  );
}

/** La captura: la fila de opciones (Día · Vehículo · Quién) y la fila con lo que se anota y Guardar. */
function CapturaVehiculo({
  tipo,
  guardarTexto,
  sucursal,
  hoy,
  fecha,
  onFecha,
  vehiculos,
  vendedores,
  nombres,
  editando,
  version,
  onCancelar,
  onGuardado,
  onSucio,
}: {
  tipo: TipoVehiculo;
  guardarTexto: string;
  sucursal: string;
  hoy: string;
  fecha: string;
  onFecha: (fecha: string) => void;
  vehiculos: Vehiculo[];
  vendedores: Vendedor[];
  nombres: string[];
  editando: Registro | null;
  /** Cambia al guardar o eliminar: el último kilometraje se vuelve a pedir. */
  version: number;
  onCancelar: () => void;
  onGuardado: () => void;
  onSucio: (sucio: boolean) => void;
}) {
  const km = tipo === "kilometraje";
  const kmEditado = editando && esKm(editando) ? editando : null;
  const [vehiculo, setVehiculo] = useState(editando?.vehiculo.id ?? "");
  const [quien, setQuien] = useState(editando?.vendedor ? `v:${editando.vendedor.id}` : editando?.nombre ? `n:${editando.nombre}` : "");
  const [otroNombre, setOtroNombre] = useState("");
  const [inicial, setInicial] = useState(kmEditado ? String(kmEditado.kmInicial) : "");
  const [final, setFinal] = useState(kmEditado ? String(kmEditado.kmFinal) : "");
  const [comentario, setComentario] = useState(editando && !esKm(editando) ? editando.comentario : "");
  const [ultimo, setUltimo] = useState<{ vehiculo: string; fecha: string; datos: RespuestaUltimoKm } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sucio = editando !== null || inicial.trim() !== "" || final.trim() !== "" || comentario.trim() !== "" || otroNombre.trim() !== "";
  useEffect(() => {
    onSucio(sucio);
  }, [sucio, onSucio]);
  useEffect(() => () => onSucio(false), [onSucio]);

  const editandoId = editando?.id ?? null;
  useEffect(() => {
    if (!km || vehiculo === "") return;
    let vigente = true;
    ultimoKm(vehiculo, fecha, editandoId).then(
      (datos) => vigente && setUltimo({ vehiculo, fecha, datos }),
      // Sin el dato no se avisa; el servidor revisa igual al guardar.
      () => vigente && setUltimo(null),
    );
    return () => {
      vigente = false;
    };
  }, [km, vehiculo, fecha, editandoId, version]);
  // El de otro vehículo o día no se enseña mientras llega el nuevo.
  const ultimoVigente = ultimo && ultimo.vehiculo === vehiculo && ultimo.fecha === fecha ? ultimo.datos : null;

  // Vehículos activos; el del registro que se corrige aunque ya no lo esté. Igual los vendedores.
  const vehiculosActivos = vehiculos.filter((v) => v.activo).map((v) => ({ id: v.id, nombre: v.nombre }));
  const opcionesVehiculo =
    editando && !vehiculosActivos.some((v) => v.id === editando.vehiculo.id) ? [...vehiculosActivos, editando.vehiculo] : vehiculosActivos;
  const vendedoresActivos = vendedores.filter((v) => v.activo).map((v) => ({ id: v.id, nombre: v.nombre }));
  const opcionesVendedor =
    editando?.vendedor && !vendedoresActivos.some((v) => v.id === editando.vendedor!.id)
      ? [...vendedoresActivos, editando.vendedor]
      : vendedoresActivos;
  // El nombre elegido se conserva aunque ya no venga en la lista (se eliminó su único registro, o no cargó).
  const elegidoNombre = quien.startsWith("n:") ? quien.slice(2) : null;
  const opcionesNombre = [...new Set([...nombres, editando?.nombre, elegidoNombre])].filter((n): n is string => !!n);

  const kmInicial = leerKm(inicial);
  const kmFinal = leerKm(final);
  const malEscrito = (inicial.trim() !== "" && kmInicial === null) || (final.trim() !== "" && kmFinal === null);
  const finalMenor = kmInicial !== null && kmFinal !== null && kmFinal < kmInicial;
  const menorQueUltimo = kmInicial !== null && ultimoVigente?.ultimo != null && kmInicial < ultimoVigente.ultimo.km;
  const hayQuien = quien === OTRO ? otroNombre.trim() !== "" : quien !== "";
  const puedeGuardar =
    !guardando &&
    vehiculo !== "" &&
    hayQuien &&
    fecha !== "" &&
    fecha <= hoy &&
    (km ? kmInicial !== null && kmFinal !== null && !finalMenor && !menorQueUltimo : comentario.trim() !== "");

  function cambiarFecha(dia: string) {
    if (dia === "" || dia > hoy) return;
    onFecha(dia);
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    const elegido =
      quien === OTRO
        ? quienEscrito(otroNombre, vendedores, opcionesNombre)
        : quien.startsWith("v:")
          ? { vendedorId: quien.slice(2), nombre: null }
          : { vendedorId: null, nombre: quien.slice(2) };
    const comunes = { fecha, vehiculoId: vehiculo, ...elegido };
    try {
      if (km) await guardarKilometraje(editandoId, sucursal, { ...comunes, kmInicial: kmInicial!, kmFinal: kmFinal! });
      else await guardarMantenimiento(editandoId, sucursal, { ...comunes, comentario: comentario.trim() });
      onGuardado();
    } catch (err) {
      setError(mensajeDe(err, "No se pudo guardar el registro."));
      setGuardando(false);
    }
  }

  let textoUltimo: string | null = null;
  if (km && ultimoVigente) {
    if (ultimoVigente.ultimo)
      textoUltimo = `Último: ${kmTexto(ultimoVigente.ultimo.km)} (${formatearDiaCorto(ultimoVigente.ultimo.fecha)}, ${ultimoVigente.ultimo.quien})`;
    else
      textoUltimo =
        ultimoVigente.kmAlta !== null ? `Sin registros; en su alta: ${kmTexto(ultimoVigente.kmAlta)}` : "Sin registros anteriores";
  }

  const id = (campo: string) => `${campo}-${tipo}`;
  const ETIQUETA = "text-sm text-muted-foreground";

  const botones = (
    <>
      {editando && (
        <Button type="button" variant="outline" className="h-10 px-4" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
      )}
      <Button type="button" className="h-10 px-5 font-semibold" disabled={!puedeGuardar} onClick={() => void guardar()}>
        {guardando ? "Guardando…" : editando ? "Guardar cambios" : guardarTexto}
      </Button>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-2">
          <label htmlFor={id("dia")} className={ETIQUETA}>
            Día
          </label>
          <Entrada id={id("dia")} type="date" required max={hoy} value={fecha} onChange={(e) => cambiarFecha(e.target.value)} className="w-40" />
          <div role="group" aria-label="Atajos de día" className="flex items-center gap-0.5">
            <Button type="button" variant="ghost" size="sm" onClick={() => cambiarFecha(hoy)}>
              Hoy
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => cambiarFecha(diaAnterior(hoy))}>
              Ayer
            </Button>
          </div>
          <span className={ETIQUETA}>{diaEscrito(fecha, hoy)}</span>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={id("vehiculo")} className={ETIQUETA}>
            Vehículo
          </label>
          <Lista id={id("vehiculo")} value={vehiculo} onChange={(e) => setVehiculo(e.target.value)} disabled={guardando} className="w-48">
            <option value="">Elige uno…</option>
            {opcionesVehiculo.map((v) => (
              <option key={v.id} value={v.id}>
                {v.nombre}
              </option>
            ))}
          </Lista>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={id("quien")} className={ETIQUETA}>
            Quién
          </label>
          <Lista id={id("quien")} value={quien} onChange={(e) => setQuien(e.target.value)} disabled={guardando} className="w-40">
            <option value="">Elige uno…</option>
            {opcionesVendedor.length > 0 && (
              <optgroup label="Vendedores">
                {opcionesVendedor.map((v) => (
                  <option key={v.id} value={`v:${v.id}`}>
                    {v.nombre}
                  </option>
                ))}
              </optgroup>
            )}
            {opcionesNombre.length > 0 && (
              <optgroup label="Otros">
                {opcionesNombre.map((n) => (
                  <option key={n} value={`n:${n}`}>
                    {n}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={OTRO}>Otro nombre…</option>
          </Lista>
          {quien === OTRO && (
            <Entrada
              aria-label="Nombre"
              placeholder="Escribe el nombre"
              maxLength={MAX_NOMBRE_QUIEN}
              autoFocus
              value={otroNombre}
              onChange={(e) => setOtroNombre(e.target.value)}
              disabled={guardando}
              className="w-44"
            />
          )}
        </div>
      </div>

      {editando && <Aviso tono="informacion">{`Corrigiendo el registro de las ${editando.hora} (${editando.vehiculo.nombre}).`}</Aviso>}
      {malEscrito && <Aviso tono="error">El kilometraje es un número, con un decimal a lo más.</Aviso>}
      {finalMenor && <Aviso tono="error">El km final no puede ser menor que el km inicial.</Aviso>}
      {menorQueUltimo && <Aviso tono="error">El km inicial no puede ser menor que el último kilometraje del vehículo.</Aviso>}
      {error && <Aviso tono="error">{error}</Aviso>}

      {km ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <label htmlFor={id("inicial")} className={ETIQUETA}>
              Km inicial
            </label>
            <Entrada
              id={id("inicial")}
              inputMode="decimal"
              autoComplete="off"
              value={inicial}
              onChange={(e) => setInicial(e.target.value)}
              disabled={guardando}
              aria-invalid={menorQueUltimo || undefined}
              className="h-10 w-32 text-right"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor={id("final")} className={ETIQUETA}>
              Km final
            </label>
            <Entrada
              id={id("final")}
              inputMode="decimal"
              autoComplete="off"
              value={final}
              onChange={(e) => setFinal(e.target.value)}
              disabled={guardando}
              aria-invalid={finalMenor || undefined}
              className="h-10 w-32 text-right"
            />
          </div>
          {kmInicial !== null && kmFinal !== null && !finalMenor && (
            <p role="status" className="text-sm font-semibold whitespace-nowrap">{`Recorridos: ${kmTexto(recorridos(kmInicial, kmFinal))}`}</p>
          )}
          {textoUltimo && <p className={cn(ETIQUETA, "min-w-0")}>{textoUltimo}</p>}
          <div className="ml-auto flex items-center gap-4">{botones}</div>
        </div>
      ) : (
        <div className="flex items-center gap-4">
          <Entrada
            aria-label="Comentario"
            placeholder="Comentario"
            maxLength={MAX_COMENTARIO_MANTENIMIENTO}
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            disabled={guardando}
            className="h-10 min-w-0 flex-1"
          />
          {botones}
        </div>
      )}
    </div>
  );
}
