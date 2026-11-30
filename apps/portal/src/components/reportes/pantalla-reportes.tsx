"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Aviso } from "@/components/ui/aviso";
import { BotonExcel } from "@/components/ui/boton-excel";
import { EncabezadoPantalla, Pantalla } from "@/components/ui/encabezado-pantalla";
import { EstadoPantalla } from "@/components/ui/estado-pantalla";
import { Pestanas } from "@/components/ui/pestanas";
import { SelectorSegmentado } from "@/components/ui/selector-segmentado";
import { mensajeDe } from "@/lib/api";
import { listarClientes, type ClienteResumen } from "@/lib/clientes";
import { exportarExcel } from "@/lib/excel/exportar";
import { primerDiaDelMes } from "@/lib/fechas";
import {
  GRUPOS,
  leerOpciones,
  leerReporte,
  REPORTES,
  type ClaveReporte,
  type FiltrosReporte,
  type Grupo,
  type Cobranza,
  type CuentasPerdidas,
  type CuentasPorCobrar,
  type CuentasPorCobrarDetallado,
  type OpcionesReporte,
  type Kilometraje,
  type RenglonCliente,
  type RenglonKmDetallado,
  type RenglonKmResumido,
  type RenglonMantenimiento,
  type RenglonMerma,
  type RenglonProduccionCompras,
  type RenglonPromocion,
  type RenglonProspecto,
  type RenglonRetiro,
  type ReporteLista,
  type ReporteProducto,
  type VentasCliente,
  type VentasGeneral,
  type VentasProducto,
} from "@/lib/reportes-informacion";
import { definicionExcel } from "@/lib/reportes-informacion-excel";
import { listarSucursales } from "@/lib/sucursales";
import { hoyEnTijuana } from "@/lib/ventas";
import {
  aFiltros,
  BarraFiltrosReporte,
  casillasVacias,
  MENSAJE_SIN_CASILLAS,
  sanear,
  sinCliente,
  sinFiltrosDeSucursal,
  type SeleccionReporte,
} from "./barra-filtros-reporte";
import { TablaClientes } from "./tabla-clientes";
import { TablaCobranza } from "./tabla-cobranza";
import { TablaConsumo } from "./tabla-consumo";
import { TablaCuentasPerdidas } from "./tabla-cuentas-perdidas";
import { TablaCuentasPorCobrar } from "./tabla-cuentas-por-cobrar";
import { TablaCxcDetallado } from "./tabla-cxc-detallado";
import { TablaKilometraje } from "./tabla-kilometraje";
import { TablaMantenimiento } from "./tabla-mantenimiento";
import { TablaMerma } from "./tabla-merma";
import { TablaProduccionCompras } from "./tabla-produccion-compras";
import { TablaPromociones } from "./tabla-promociones";
import { TablaProspectos } from "./tabla-prospectos";
import { TablaRetiroMerma } from "./tabla-retiro-merma";
import { TablaVentasCliente } from "./tabla-ventas-cliente";
import { TablaVentasGeneral } from "./tabla-ventas-general";
import { TablaVentasProducto } from "./tabla-ventas-producto";

const TITULO = "Reportes";
const DESCRIPCION = "La información de todo lo que se captura. Cada reporte se descarga en Excel.";
const POR_OMISION: ClaveReporte = "ventas-general";

const esReporte = (r: string | null): r is ClaveReporte => REPORTES.some((x) => x.clave === r);
const grupoDe = (r: ClaveReporte): Grupo => REPORTES.find((x) => x.clave === r)?.grupo ?? "ventas";
const textoTope = (tope: number) => `Son más de ${tope.toLocaleString("es-MX")} renglones; acota las fechas.`;

/**
 * Información → Reportes (spec 2026-11-28-reportes-fijos, G1–G7): los 16 reportes del tío en 5
 * grupos. La sucursal es la del menú lateral (prop `sucursal`); el reporte elegido va en la URL.
 * La página NO la monta con `key={sucursal}`: cambiar de sucursal vuelve a consultar con las
 * mismas fechas y filtros (quitando lo que la nueva sucursal no tiene).
 */
export function PantallaReportes({ sucursal, reporte }: { sucursal: string | null; reporte: string | null }) {
  const { usuario, puede, cargando } = useAuth();
  if (cargando) return <EstadoPantalla titulo={TITULO} tipo="cargando" />;
  if (!puede("reportes.ver")) return <EstadoPantalla titulo={TITULO} tipo="sin-permiso" />;
  // Un usuario atado siempre ve la suya; un General, la del menú o Todas.
  const codigo =
    usuario?.sucursal?.codigo ?? (sucursal && sucursal.toLowerCase() !== "todas" ? sucursal.toUpperCase() : "todas");
  return <Reportes sucursal={codigo} inicial={esReporte(reporte) ? reporte : POR_OMISION} />;
}

/** Lo que llegó de una sucursal; `null` en `datos` = la llamada falló (no se sanea nada). */
interface DeSucursal<T> {
  sucursal: string;
  datos: T | null;
}

interface Resultado {
  reporte: ClaveReporte;
  datos: unknown;
  /** `tope` de la respuesta: más renglones que los que caben en pantalla (Cobranza y CxC no lo traen). */
  tope: number | null;
  /** La sucursal con que se pidió: bajo otra no se enseña (Todas pinta distinto que una sola). */
  sucursal: string;
  /** Consumo y Kilometraje: la forma de los renglones depende de la vista con que se pidió. */
  vista: SeleccionReporte["vista"];
}

const AVISO_OPCIONES = "No se pudieron cargar las opciones de esta sucursal; los filtros quedaron en Todos.";
const AVISO_CLIENTES = "No se pudo cargar la lista de clientes de esta sucursal; el cliente quedó en Todos.";

function seleccionInicial(): SeleccionReporte {
  const hoy = hoyEnTijuana();
  return {
    desde: primerDiaDelMes(hoy),
    hasta: hoy,
    corte: hoy,
    vendedor: null,
    persona: null,
    quien: null,
    vehiculo: null,
    cliente: null,
    tamanos: null,
    productos: null,
    causas: null,
    recibida: false,
    tipoCliente: null,
    vencidas: false,
    vista: "resumido",
  };
}

function Reportes({ sucursal, inicial }: { sucursal: string; inicial: ClaveReporte }) {
  const [reporte, setReporte] = useState<ClaveReporte>(inicial);
  // Lo escrito en la barra y lo ya consultado: cambiar de reporte o de sucursal usa lo consultado.
  const [editando, setEditando] = useState<SeleccionReporte>(seleccionInicial);
  const [consultada, setConsultada] = useState<SeleccionReporte>(editando);
  const [opciones, setOpciones] = useState<DeSucursal<OpcionesReporte> | null>(null);
  const [clientes, setClientes] = useState<DeSucursal<ClienteResumen[]> | null>(null);
  const [sucursales, setSucursales] = useState<Record<string, string>>({});
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [cargandoDatos, setCargandoDatos] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [avisoFiltro, setAvisoFiltro] = useState<string | null>(null);
  const [avisoListas, setAvisoListas] = useState<{ opciones: boolean; clientes: boolean }>({ opciones: false, clientes: false });
  const [avisoExcel, setAvisoExcel] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const ultima = useRef(0);

  // Nombres de las sucursales por código (Excel y color de los bloques). Sin ellos sale el código.
  useEffect(() => {
    listarSucursales("todas").then(
      (lista) => setSucursales(Object.fromEntries(lista.map((s) => [s.codigo, s.nombre]))),
      () => {},
    );
  }, []);

  // Opciones y clientes de la sucursal. Al llegar se sanea lo elegido en el mismo render, así la
  // consulta de la nueva sucursal nunca sale con un vendedor, persona o cliente de la anterior.
  useEffect(() => {
    let vigente = true;
    // El aviso era de la sucursal anterior.
    setAvisoListas({ opciones: false, clientes: false });
    leerOpciones(sucursal).then(
      (datos) => {
        if (!vigente) return;
        setOpciones({ sucursal, datos });
        setAvisoListas((a) => ({ ...a, opciones: false }));
        setEditando((s) => sanear(s, datos, null));
        setConsultada((s) => sanear(s, datos, null));
      },
      () => {
        if (!vigente) return;
        // Sin opciones no se sabe qué es de la nueva sucursal: todo a "Todos", en el mismo render.
        setOpciones({ sucursal, datos: null });
        setAvisoListas((a) => ({ ...a, opciones: true }));
        setEditando(sinFiltrosDeSucursal);
        setConsultada(sinFiltrosDeSucursal);
      },
    );
    listarClientes(sucursal, "todos").then(
      (lista) => {
        if (!vigente) return;
        setClientes({ sucursal, datos: lista });
        setAvisoListas((a) => ({ ...a, clientes: false }));
        setEditando((s) => sanear(s, null, lista));
        setConsultada((s) => sanear(s, null, lista));
      },
      () => {
        if (!vigente) return;
        setClientes({ sucursal, datos: null });
        setAvisoListas((a) => ({ ...a, clientes: true }));
        setEditando(sinCliente);
        setConsultada(sinCliente);
      },
    );
    return () => {
      vigente = false;
    };
  }, [sucursal]);

  const opcionesListas = opciones?.sucursal === sucursal;
  const clientesListos = clientes?.sucursal === sucursal;
  // Con un cliente elegido se espera a la lista de la sucursal (para quitarlo si no es de ella).
  const listo = opcionesListas && (consultada.cliente === null || clientesListos);
  const datosOpciones = opcionesListas ? opciones.datos : null;

  useEffect(() => {
    // Antes de esperar a las opciones: una respuesta de la sucursal anterior que llegue mientras
    // tanto ya no es la última y no se pinta.
    const esta = ++ultima.current;
    setCargandoDatos(true);
    if (!listo) return;
    const filtros = aFiltros(consultada, sucursal, datosOpciones);
    leerReporte<{ tope?: number | null }>(reporte, filtros)
      .then((datos) => {
        if (esta !== ultima.current) return;
        setResultado({ reporte, datos, tope: datos.tope ?? null, vista: consultada.vista, sucursal });
        setError(null);
      })
      .catch((err: unknown) => {
        if (esta !== ultima.current) return;
        setResultado(null);
        setError(mensajeDe(err, "No se pudo cargar el reporte."));
      })
      .finally(() => {
        if (esta === ultima.current) setCargandoDatos(false);
      });
  }, [listo, reporte, consultada, sucursal, datosOpciones]);

  function elegirReporte(r: ClaveReporte) {
    if (r === reporte) return;
    setReporte(r);
    // La barra enseña lo consultado: lo escrito sin Mostrar no se cuela en otro reporte.
    setEditando(consultada);
    setAvisoFiltro(null);
    setAvisoExcel(null);
    const params = new URLSearchParams(window.location.search);
    params.set("reporte", r);
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  }

  function alMostrar(s: SeleccionReporte) {
    setAvisoExcel(null);
    if (casillasVacias(reporte, s)) {
      setAvisoFiltro(MENSAJE_SIN_CASILLAS);
      return;
    }
    setAvisoFiltro(null);
    // "Esta semana" y "Este mes" terminan en un día futuro y el servidor lo rechaza: se recorta a hoy.
    const hoy = hoyEnTijuana();
    const lista = { ...s, hasta: s.hasta > hoy ? hoy : s.hasta };
    setEditando(lista);
    setConsultada(lista);
  }

  function alCambiarVista(vista: SeleccionReporte["vista"]) {
    setEditando((s) => ({ ...s, vista }));
    setConsultada((s) => ({ ...s, vista }));
  }

  const nombres = useMemo(() => {
    const salida: Record<string, string> = { ...sucursales };
    for (const v of datosOpciones?.vendedores ?? []) salida[v.id] = v.nombre;
    for (const u of datosOpciones?.usuarios ?? []) salida[u.id] = u.nombre;
    for (const p of datosOpciones?.presentaciones ?? []) salida[p.id] = p.volumen;
    for (const p of datosOpciones?.productos ?? []) salida[p.id] = p.nombre;
    for (const c of datosOpciones?.causas ?? []) salida[c.id] = c.nombre;
    for (const v of datosOpciones?.vehiculos ?? []) salida[v.id] = v.nombre;
    if (consultada.cliente) salida[consultada.cliente.id] = consultada.cliente.nombre;
    return salida;
  }, [sucursales, datosOpciones, consultada.cliente]);

  async function alExportar() {
    setAvisoExcel(null);
    setExportando(true);
    // Lo consultado (no lo escrito sin Mostrar), con la misma vista que la consulta.
    const filtros: FiltrosReporte = aFiltros(consultada, sucursal, datosOpciones);
    try {
      const datos = await leerReporte<{ tope?: number | null }>(reporte, filtros, true);
      // Cobranza y Cuentas por Cobrar no traen `tope` (un renglón por día o por sucursal).
      if (datos.tope != null) {
        setAvisoExcel(textoTope(datos.tope));
        return;
      }
      await exportarExcel(definicionExcel(reporte, datos, filtros, nombres));
    } catch (err) {
      setAvisoExcel(mensajeDe(err, "No se pudo exportar el Excel."));
    } finally {
      setExportando(false);
    }
  }

  const grupo = grupoDe(reporte);
  const todas = sucursal === "todas";
  const codigos = useMemo(
    () => Object.fromEntries(Object.entries(sucursales).map(([codigo, nombre]) => [nombre, codigo])),
    [sucursales],
  );

  const selector = (g: Grupo) => (
    <SelectorSegmentado
      etiqueta="Reporte"
      valor={reporte}
      onCambio={elegirReporte}
      opciones={REPORTES.filter((x) => x.grupo === g).map((x) => ({ valor: x.clave, texto: x.etiqueta }))}
    />
  );

  const vigente =
    resultado &&
    resultado.reporte === reporte &&
    resultado.sucursal === sucursal &&
    ((reporte !== "consumo" && reporte !== "kilometraje") || resultado.vista === consultada.vista)
      ? resultado
      : null;

  return (
    <Pantalla>
      <EncabezadoPantalla titulo={TITULO} descripcion={DESCRIPCION} />

      <Pestanas
        etiqueta="Grupos de reportes"
        valor={grupo}
        onCambio={(g) => {
          const primero = REPORTES.find((x) => x.grupo === g);
          if (primero) elegirReporte(primero.clave);
        }}
        pestanas={GRUPOS.map((g) => ({ valor: g.clave, etiqueta: g.etiqueta, contenido: selector(g.clave) }))}
      />

      <BarraFiltrosReporte
        reporte={reporte}
        seleccion={editando}
        onCambio={setEditando}
        onMostrar={alMostrar}
        onVista={alCambiarVista}
        opciones={datosOpciones}
        clientes={clientesListos ? (clientes.datos ?? []) : []}
        deshabilitado={cargandoDatos && listo}
        acciones={
          <BotonExcel
            exportando={exportando}
            disabled={!vigente || vigente.tope !== null}
            onClick={() => void alExportar()}
          />
        }
      />

      {avisoListas.opciones && <Aviso tono="advertencia">{AVISO_OPCIONES}</Aviso>}
      {avisoListas.clientes && <Aviso tono="advertencia">{AVISO_CLIENTES}</Aviso>}
      {avisoFiltro && <Aviso tono="advertencia">{avisoFiltro}</Aviso>}
      {avisoExcel && <Aviso tono="advertencia">{avisoExcel}</Aviso>}
      {error && <Aviso tono="error">{error}</Aviso>}
      {cargandoDatos && !vigente && !error && <EstadoPantalla tipo="cargando" />}
      {vigente &&
        (vigente.tope !== null ? (
          <Aviso tono="advertencia">{textoTope(vigente.tope)}</Aviso>
        ) : (
          <div className={cargandoDatos ? "opacity-60" : undefined}>
            <TablaDe resultado={vigente} todas={todas} codigos={codigos} />
          </div>
        ))}
    </Pantalla>
  );
}

function TablaDe({
  resultado,
  todas,
  codigos,
}: {
  resultado: Resultado;
  todas: boolean;
  codigos: Record<string, string>;
}) {
  switch (resultado.reporte) {
    case "ventas-general":
      return <TablaVentasGeneral datos={resultado.datos as VentasGeneral} codigos={codigos} />;
    case "ventas-producto":
      return <TablaVentasProducto datos={resultado.datos as VentasProducto} todas={todas} />;
    case "ventas-cliente":
      return <TablaVentasCliente datos={resultado.datos as VentasCliente} todas={todas} />;
    case "cobranza":
      return <TablaCobranza datos={resultado.datos as Cobranza} />;
    case "cuentas-por-cobrar":
      return <TablaCuentasPorCobrar datos={resultado.datos as CuentasPorCobrar} todas={todas} />;
    case "cuentas-por-cobrar-detallado":
      return <TablaCxcDetallado datos={resultado.datos as CuentasPorCobrarDetallado} todas={todas} />;
    case "cuentas-perdidas":
      return <TablaCuentasPerdidas datos={resultado.datos as CuentasPerdidas} todas={todas} />;
    case "merma":
      return <TablaMerma datos={resultado.datos as ReporteProducto<RenglonMerma>} todas={todas} />;
    case "retiro-merma":
      return <TablaRetiroMerma datos={resultado.datos as ReporteProducto<RenglonRetiro>} todas={todas} />;
    case "promociones":
      return <TablaPromociones datos={resultado.datos as ReporteProducto<RenglonPromocion>} todas={todas} />;
    case "consumo":
      return (
        <TablaConsumo
          datos={resultado.datos as Parameters<typeof TablaConsumo>[0]["datos"]}
          vista={resultado.vista}
          todas={todas}
        />
      );
    case "produccion-compras":
      return <TablaProduccionCompras datos={resultado.datos as ReporteProducto<RenglonProduccionCompras>} todas={todas} />;
    case "prospectos":
      return <TablaProspectos datos={resultado.datos as ReporteLista<RenglonProspecto>} todas={todas} />;
    case "clientes":
      return <TablaClientes datos={resultado.datos as ReporteLista<RenglonCliente>} todas={todas} />;
    case "kilometraje":
      return (
        <TablaKilometraje
          datos={resultado.datos as Kilometraje<RenglonKmResumido> | Kilometraje<RenglonKmDetallado>}
          vista={resultado.vista}
          todas={todas}
        />
      );
    case "mantenimiento-vehiculos":
      return <TablaMantenimiento datos={resultado.datos as ReporteLista<RenglonMantenimiento>} todas={todas} />;
  }
}
