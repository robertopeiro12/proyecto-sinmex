"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Aviso } from "@/components/ui/aviso";
import { useConfirmar } from "@/components/ui/confirmar";
import { EncabezadoPantalla, Pantalla } from "@/components/ui/encabezado-pantalla";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { Pestanas } from "@/components/ui/pestanas";
import { listarClientes, type ClienteResumen } from "@/lib/clientes";
import { presentacionesParaAgregar } from "@/lib/cortes";
import { llevaCliente, TIPOS_PROCESO, type MermaDe, type Proceso, type ProcesosDelDia, type TipoProceso } from "@/lib/procesos";
import { listarMotivosMerma, type MotivoMerma } from "@/lib/motivos-merma";
import { TIPOS_VEHICULO, type TipoVehiculo } from "@/lib/procesos-vehiculos";
import { listarProductos, type Producto } from "@/lib/productos";
import { listarVehiculos, type Vehiculo } from "@/lib/vehiculos";
import { listarVendedores, type Vendedor } from "@/lib/vendedores";
import { hoyEnTijuana } from "@/lib/ventas";
import type { OpcionPresentacion } from "./caja-productos";
import { CapturaProceso, QUIEN_OFICINA } from "./captura-proceso";
import { ListaProcesos } from "./lista-procesos";
import { ClienteProcesos } from "./cliente-procesos";
import { PestanaNotas } from "./pestana-notas";
import { PestanaVehiculos } from "./pestana-vehiculos";
import { PestanaVentas } from "./pestana-ventas";

const TITULO = "Procesos";
const DESCRIPCION = "Lo que captura administración, de cada cliente y de los vehículos.";

/** Las pestañas de Procesos PR B, antes de los tipos de PR A. `null` = basta la sesión (D5). */
const PESTANAS_VENTAS: { valor: string; etiqueta: string; permiso: string | null }[] = [
  { valor: "ventas", etiqueta: "Ventas", permiso: "venta.registrar" },
  { valor: "notas", etiqueta: "Notas", permiso: null },
];

/**
 * Operación › Procesos (PR A, D0/D1; PR B): el cliente arriba y una pestaña por proceso
 * (solo las que el usuario puede usar): Ventas y Notas (PR B), luego Merma, Cambios,
 * Consumos, Promoción y Descuentos, cada una con su captura arriba y la lista del día abajo.
 * Cambiar de cliente o de pestaña limpia la captura: si hay algo escrito (o un cobro a
 * medio capturar), pregunta antes. La página la monta con `key={sucursal}`.
 */
export function PantallaProcesos({
  sucursal,
  pestanaInicial = null,
  clienteInicial = null,
  notaInicial = null,
}: {
  sucursal: string | null;
  /** La pestaña con que abre (`ventas`, `notas`, `merma`, …); sin ella, la primera. */
  pestanaInicial?: string | null;
  /** El cliente que abre elegido (id), del botón Cobrar de Cuentas por Cobrar. */
  clienteInicial?: string | null;
  /** La nota que abre palomeada en Notas (id de la venta). */
  notaInicial?: string | null;
}) {
  const { usuario, puede, cargando } = useAuth();
  const [actual, setActual] = useState<string | null>(pestanaInicial);
  // "Ver en Notas" de Ventas: Notas abre buscando ese folio.
  const [busquedaNotas, setBusquedaNotas] = useState<string | null>(null);
  // Sube cuando algo cambia la deuda del cliente (venta, cobro, factura): su línea se vuelve a pedir.
  const [versionCliente, setVersionCliente] = useState(0);
  const recargarCliente = useCallback(() => setVersionCliente((v) => v + 1), []);
  const [cliente, setCliente] = useState<ClienteResumen | null>(null);
  const [clientes, setClientes] = useState<ClienteResumen[]>([]);
  const [vendedores, setVendedores] = useState<Vendedor[]>([]);
  const [mermaDe, setMermaDe] = useState<MermaDe>("cliente");
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [motivos, setMotivos] = useState<MotivoMerma[]>([]);
  // La nota palomeada de entrada solo vale para el cliente con que se abrió.
  const [notaDeEntrada, setNotaDeEntrada] = useState<string | null>(notaInicial);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const sucio = useRef(false);
  const avisarSucio = useCallback((s: boolean) => {
    sucio.current = s;
  }, []);
  const { confirmar, ventana } = useConfirmar();

  const codigo = usuario?.sucursal?.codigo ?? (sucursal && sucursal.toLowerCase() !== "todas" ? sucursal.toUpperCase() : null);
  const tipos = TIPOS_PROCESO.filter((t) => puede(t.permiso));
  const hayTipos = tipos.length > 0;
  const tiposVehiculo = TIPOS_VEHICULO.filter((t) => puede(t.permiso));
  const hayVehiculos = tiposVehiculo.length > 0;
  const hayMerma = tipos.some((t) => t.tipo === "merma");
  const pestanas = [
    ...PESTANAS_VENTAS.filter((p) => p.permiso === null || puede(p.permiso)),
    ...tipos.map((t) => ({ valor: t.tipo as string, etiqueta: t.etiqueta })),
    ...tiposVehiculo.map((t) => ({ valor: t.tipo as string, etiqueta: t.etiqueta })),
  ];

  useEffect(() => {
    if (!codigo) return;
    let vigente = true;
    const fallo = (texto: string) => () => vigente && setErrorCarga(texto);
    listarClientes(codigo, "todos").then((c) => {
        if (!vigente) return;
        setClientes(c);
        const inicial = clienteInicial ? c.find((x) => x.id === clienteInicial) : undefined;
        if (inicial) setCliente((actual) => actual ?? inicial);
      },
      fallo("No se pudieron cargar los clientes."));
    // Ventas y Notas no usan vendedores, vehículos ni productos de aquí.
    if (hayTipos || hayVehiculos)
      listarVendedores(codigo).then(
        (v) => vigente && setVendedores(v.filter((x) => x.sucursalCodigo === codigo)),
        fallo("No se pudieron cargar los vendedores."),
      );
    if (hayVehiculos)
      listarVehiculos(codigo).then(
        (v) => vigente && setVehiculos(v.filter((x) => x.sucursalCodigo === codigo)),
        fallo("No se pudieron cargar los vehículos."),
      );
    // Todas las vivas: la captura filtra según sea de cliente o de almacén.
    if (hayMerma) listarMotivosMerma().then((m) => vigente && setMotivos(m), fallo("No se pudieron cargar las causas de merma."));
    if (hayTipos) listarProductos().then((p) => vigente && setProductos(p), fallo("No se pudieron cargar los productos."));
    return () => {
      vigente = false;
    };
    // clienteInicial solo se usa al montar (la página vuelve a montar con otra `key`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigo, hayTipos, hayMerma, hayVehiculos]);

  const opciones: OpcionPresentacion[] = useMemo(() => presentacionesParaAgregar(productos, []), [productos]);

  /** ¿Se puede soltar lo escrito? Pregunta solo si hay algo. */
  async function soltarCaptura(): Promise<boolean> {
    if (!sucio.current) return true;
    const si = await confirmar({
      titulo: "¿Descartar lo que escribiste?",
      descripcion: "La captura en curso no se ha guardado y se pierde.",
      confirmar: "Descartar",
      tono: "normal",
    });
    if (si) sucio.current = false;
    return si;
  }

  async function cambiarCliente(nuevo: ClienteResumen | null) {
    if (!(await soltarCaptura())) return;
    // La búsqueda que dejó "Ver en Notas" era del cliente anterior.
    setBusquedaNotas(null);
    setNotaDeEntrada(null);
    setCliente(nuevo);
  }

  async function cambiarPestana(valor: string) {
    if (!(await soltarCaptura())) return;
    setBusquedaNotas(null);
    setNotaDeEntrada(null);
    setMermaDe("cliente");
    setActual(valor);
  }

  /** Ventas → "Ver en Notas": lo grabado ya no está sucio. */
  function verEnNotas(folio: string) {
    sucio.current = false;
    setBusquedaNotas(folio);
    setActual("notas");
  }

  if (cargando) return <EstadoPantalla titulo={TITULO} tipo="cargando" />;
  if (!codigo) return <EstadoPantalla titulo={TITULO} tipo="elige-sucursal" />;

  const visible = pestanas.some((p) => p.valor === actual) ? (actual as string) : pestanas[0].valor;

  // El buscador de cliente solo sale donde se usa. Lo elegido se conserva: al volver a una pestaña
  // de cliente sigue ahí.
  const esDeCliente = visible === "ventas" || visible === "notas" || llevaCliente(visible as TipoProceso, mermaDe);

  function contenido(valor: string) {
    if (visible !== valor || !codigo) return null;
    if (valor === "ventas")
      return (
        <PestanaVentas
          sucursal={codigo}
          cliente={cliente}
          onVerEnNotas={verEnNotas}
          onSucio={avisarSucio}
          onRegistrada={recargarCliente}
        />
      );
    if (valor === "notas")
      return (
        <PestanaNotas
          key={`notas|${cliente?.id ?? ""}`}
          sucursal={codigo}
          cliente={cliente}
          busquedaInicial={busquedaNotas}
          notaInicial={cliente?.id === clienteInicial ? notaDeEntrada : null}
          onSucio={avisarSucio}
          onCambio={recargarCliente}
        />
      );
    if (TIPOS_VEHICULO.some((t) => t.tipo === valor))
      return (
        <PestanaVehiculos
          key={valor}
          tipo={valor as TipoVehiculo}
          sucursal={codigo}
          vehiculos={vehiculos}
          vendedores={vendedores}
          onSucio={avisarSucio}
          soltarCaptura={soltarCaptura}
        />
      );
    return (
      <PestanaProceso
        key={`${valor}|${cliente?.id ?? ""}`}
        tipo={valor as TipoProceso}
        sucursal={codigo}
        cliente={cliente}
        vendedores={vendedores}
        opciones={opciones}
        motivos={motivos}
        mermaDe={mermaDe}
        onMermaDe={setMermaDe}
        onSucio={avisarSucio}
        soltarCaptura={soltarCaptura}
      />
    );
  }

  return (
    <Pantalla>
      <EncabezadoPantalla titulo={TITULO} descripcion={DESCRIPCION} />
      {esDeCliente && (
        <ClienteProcesos
          clientes={clientes}
          cliente={cliente}
          version={versionCliente}
          onElegir={(c) => void cambiarCliente(c)}
          onQuitar={() => void cambiarCliente(null)}
        />
      )}
      {errorCarga && <Aviso tono="error">{errorCarga}</Aviso>}
      <Pestanas
        etiqueta="Tipo de proceso"
        valor={visible}
        onCambio={(v) => void cambiarPestana(v)}
        pestanas={pestanas.map((p) => ({ valor: p.valor, etiqueta: p.etiqueta, contenido: contenido(p.valor) }))}
      />
      {ventana}
    </Pantalla>
  );
}

/**
 * Una pestaña: la captura arriba y la lista del día abajo. Fecha y "¿Quién?"
 * viven aquí para que guardar o cancelar una corrección los conserve.
 */
function PestanaProceso({
  tipo,
  sucursal,
  cliente,
  vendedores,
  opciones,
  motivos,
  mermaDe,
  onMermaDe,
  onSucio,
  soltarCaptura,
}: {
  tipo: TipoProceso;
  sucursal: string;
  cliente: ClienteResumen | null;
  vendedores: Vendedor[];
  opciones: OpcionPresentacion[];
  /** Causas de merma vivas (solo se usan en Merma). */
  motivos: MotivoMerma[];
  /** Vive en la pantalla: con "almacén" se esconde el buscador de cliente. */
  mermaDe: MermaDe;
  onMermaDe: (m: MermaDe) => void;
  onSucio: (sucio: boolean) => void;
  /** Pregunta antes de perder lo escrito; `true` = se puede soltar. */
  soltarCaptura: () => Promise<boolean>;
}) {
  const hoy = hoyEnTijuana();
  const [fecha, setFecha] = useState(hoy);
  const [quien, setQuien] = useState(tipo === "descuento" ? "" : QUIEN_OFICINA);
  const [editando, setEditando] = useState<Proceso | null>(null);
  // `captura` vuelve a montar la captura (limpia) al guardar; `version` vuelve a pedir la lista.
  const [captura, setCaptura] = useState(0);
  const [version, setVersion] = useState(0);
  const [delDia, setDelDia] = useState<ProcesosDelDia | null>(null);

  const mermaDeTipo = tipo === "merma" ? mermaDe : null;
  const conCliente = llevaCliente(tipo, mermaDeTipo);
  // La lista: de este cliente en Merma de cliente, Cambios y Promoción (sin cliente, solo el
  // aviso "Elige un cliente arriba."); de la sucursal en lo demás.
  const filtro = conCliente && cliente ? { id: cliente.id } : null;
  const mostrarLista = !conCliente || cliente !== null;

  // m-2: un descuento no cambia el corte, así que volver a elegir al mismo vendedor y día
  // precarga los mismos faltantes. Se avisa (sin bloquear) con la lista que ya se cargó.
  const yaDescontado =
    tipo === "descuento" && !editando && quien !== "" && delDia?.fecha === fecha
      ? delDia.procesos.find((p) => p.vendedor?.id === quien)?.vendedor ?? null
      : null;

  async function editar(p: Proceso) {
    if (editando?.id === p.id) return;
    if (!(await soltarCaptura())) return;
    setEditando(p);
    setFecha(p.fecha);
    if (p.mermaDe) onMermaDe(p.mermaDe);
    setQuien(p.vendedor?.id ?? (tipo === "descuento" ? "" : QUIEN_OFICINA));
  }

  function terminar() {
    setEditando(null);
    setCaptura((c) => c + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      <CapturaProceso
        key={editando ? `editar-${editando.id}` : `nueva-${captura}`}
        tipo={tipo}
        sucursal={sucursal}
        hoy={hoy}
        cliente={editando ? editando.cliente : cliente}
        fecha={fecha}
        onFecha={setFecha}
        mermaDe={mermaDe}
        onMermaDe={onMermaDe}
        quien={quien}
        onQuien={setQuien}
        vendedores={vendedores}
        opciones={opciones}
        motivos={motivos}
        editando={editando}
        onCancelar={terminar}
        onGuardado={() => {
          terminar();
          setVersion((v) => v + 1);
        }}
        onSucio={onSucio}
        avisoQuien={yaDescontado ? `Ya hay un descuento de ${yaDescontado.nombre} para ese día.` : null}
      />
      {mostrarLista && (
        <ListaProcesos
          tipo={tipo}
          sucursal={sucursal}
          fecha={fecha}
          hoy={hoy}
          cliente={filtro}
          mermaDe={mermaDeTipo}
          version={version}
          editandoId={editando?.id ?? null}
          onEditar={(p) => void editar(p)}
          onEliminado={(p) => {
            if (editando?.id === p.id) terminar();
          }}
          onCargada={setDelDia}
        />
      )}
    </div>
  );
}
