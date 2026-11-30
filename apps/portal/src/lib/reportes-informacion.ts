import { apiFetch } from "./api";
import { claveTamano, mililitros } from "./cortes";

// Copia normativa de los tipos de los reportes fijos del Módulo de Información
// (Información → Reportes): apps/backend/src/modules/estadisticas/reglas-reportes.ts,
// reglas-reportes-operacion.ts, reportes.service.ts y reportes.repository.ts. El portal no
// importa del backend: un cambio de forma en un lado exige el equivalente en el otro. Spec:
// docs/superpowers/specs/2026-11-28-reportes-fijos-design.md. Dinero en CENTAVOS (el Excel
// lo baja a pesos). (`lib/reportes.ts` es del Kilometraje; este archivo es el de Información.)

export type Grupo = "ventas" | "cobranza" | "producto" | "clientes" | "vehiculos";
export type ClaveReporte =
  | "ventas-general"
  | "ventas-producto"
  | "ventas-cliente"
  | "cobranza"
  | "cuentas-por-cobrar"
  | "cuentas-por-cobrar-detallado"
  | "cuentas-perdidas"
  | "merma"
  | "retiro-merma"
  | "promociones"
  | "consumo"
  | "produccion-compras"
  | "prospectos"
  | "clientes"
  | "kilometraje"
  | "mantenimiento-vehiculos";
export type Filtro =
  | "rango"
  | "corte"
  | "presentaciones"
  | "productos"
  | "causas"
  | "vendedor"
  | "persona"
  | "vehiculo"
  | "quien"
  | "cliente"
  | "recibida"
  | "tipoCliente"
  | "vencidas"
  | "vista";

export const GRUPOS: { clave: Grupo; etiqueta: "Ventas" | "Cobranza" | "Producto" | "Clientes" | "Vehículos" }[] = [
  { clave: "ventas", etiqueta: "Ventas" },
  { clave: "cobranza", etiqueta: "Cobranza" },
  { clave: "producto", etiqueta: "Producto" },
  { clave: "clientes", etiqueta: "Clientes" },
  { clave: "vehiculos", etiqueta: "Vehículos" },
];

/** Los 16 reportes con los filtros que el tío pide para cada uno (spec, "Los 13 reportes" y Cuentas Perdidas). */
export const REPORTES: { clave: ClaveReporte; grupo: Grupo; etiqueta: string; filtros: Filtro[] }[] = [
  { clave: "ventas-general", grupo: "ventas", etiqueta: "Ventas en General", filtros: ["rango", "presentaciones"] },
  { clave: "ventas-producto", grupo: "ventas", etiqueta: "Ventas por Producto", filtros: ["rango", "presentaciones", "productos"] },
  { clave: "ventas-cliente", grupo: "ventas", etiqueta: "Ventas por Cliente", filtros: ["rango", "vendedor", "cliente", "presentaciones"] },
  { clave: "cobranza", grupo: "cobranza", etiqueta: "Cobranza", filtros: ["rango"] },
  { clave: "cuentas-por-cobrar", grupo: "cobranza", etiqueta: "Cuentas por Cobrar", filtros: ["corte"] },
  { clave: "cuentas-por-cobrar-detallado", grupo: "cobranza", etiqueta: "Cuentas por Cobrar Detallado", filtros: ["corte", "cliente", "vencidas"] },
  { clave: "cuentas-perdidas", grupo: "cobranza", etiqueta: "Cuentas Perdidas", filtros: ["rango", "vendedor", "cliente"] },
  { clave: "merma", grupo: "producto", etiqueta: "Merma", filtros: ["rango", "persona", "cliente", "recibida", "causas"] },
  { clave: "retiro-merma", grupo: "producto", etiqueta: "Retiro de Merma", filtros: ["rango", "persona", "productos"] },
  { clave: "promociones", grupo: "producto", etiqueta: "Promociones", filtros: ["rango", "persona", "tipoCliente", "productos", "presentaciones"] },
  { clave: "consumo", grupo: "producto", etiqueta: "Consumo Propio", filtros: ["rango", "vista", "presentaciones", "productos", "persona"] },
  { clave: "produccion-compras", grupo: "producto", etiqueta: "Producción/Compras", filtros: ["rango", "productos", "presentaciones"] },
  { clave: "prospectos", grupo: "clientes", etiqueta: "Prospectos", filtros: ["rango", "persona"] },
  { clave: "clientes", grupo: "clientes", etiqueta: "Clientes", filtros: ["rango", "persona"] },
  { clave: "kilometraje", grupo: "vehiculos", etiqueta: "Kilometraje", filtros: ["rango", "vista", "vehiculo", "quien"] },
  { clave: "mantenimiento-vehiculos", grupo: "vehiculos", etiqueta: "Mantenimiento de Vehículos", filtros: ["rango", "vehiculo", "quien"] },
];

/** Los filtros que el Resumido de un reporte no lleva. */
const FUERA_DEL_RESUMIDO: Partial<Record<ClaveReporte, Filtro[]>> = {
  consumo: ["productos", "persona"],
  kilometraje: ["quien"],
};

/** Los filtros que se ven y viajan con la vista elegida. */
export function filtrosActivos(r: ClaveReporte, vista: "resumido" | "detallado"): Filtro[] {
  const todos = REPORTES.find((x) => x.clave === r)?.filtros ?? [];
  const fuera = vista === "detallado" ? [] : (FUERA_DEL_RESUMIDO[r] ?? []);
  return todos.filter((x) => !fuera.includes(x));
}

export interface FiltrosReporte {
  desde: string;
  hasta: string;
  /** Fecha de cierre de Cuentas por Cobrar. */
  corte: string;
  /** Código, `todas` o null: lo decide el servidor (`resolverAlcance`). */
  sucursal: string | null;
  /** Id de vendedor o `administracion`. */
  vendedor: string | null;
  /** `v:<uuid>` (vendedor) o `u:<uuid>` (usuario). */
  persona: string | null;
  /** Reportes de Vehículos: `v:<uuid>` (vendedor) o `n:<nombre>` (escrito en Procesos). */
  quien: string | null;
  vehiculo: string | null;
  clienteId: string | null;
  /** `null` = todas las casillas (no viaja). */
  presentaciones: string[] | null;
  productos: string[] | null;
  causas: string[] | null;
  recibida: boolean;
  tipoCliente: "cliente" | "prospecto" | null;
  vencidas: boolean;
  vista: "resumido" | "detallado";
}

const RUTA = "/reportes/informacion";

/** Solo los filtros del reporte; una lista en `null` ("todas") no viaja. */
export function consultaDe(r: ClaveReporte, f: FiltrosReporte, excel = false): string {
  const activos = filtrosActivos(r, f.vista);
  const tiene = (x: Filtro) => activos.includes(x);
  const q = new URLSearchParams();
  if (tiene("rango")) {
    q.set("desde", f.desde);
    q.set("hasta", f.hasta);
  }
  if (tiene("corte")) q.set("fecha", f.corte);
  if (f.sucursal) q.set("sucursal", f.sucursal);
  if (tiene("vendedor") && f.vendedor) q.set("vendedor", f.vendedor);
  if (tiene("persona") && f.persona) q.set("persona", f.persona);
  if (tiene("quien") && f.quien) q.set("persona", f.quien);
  if (tiene("vehiculo") && f.vehiculo) q.set("vehiculo", f.vehiculo);
  if (tiene("cliente") && f.clienteId) q.set("cliente", f.clienteId);
  const lista = (clave: "presentaciones" | "productos" | "causas") => {
    const v = f[clave];
    if (tiene(clave) && v && v.length > 0) q.set(clave, v.join(","));
  };
  lista("presentaciones");
  lista("productos");
  lista("causas");
  if (tiene("recibida") && f.recibida) q.set("recibida", "1");
  if (tiene("tipoCliente") && f.tipoCliente) q.set("tipoCliente", f.tipoCliente);
  if (tiene("vencidas") && f.vencidas) q.set("vencidas", "1");
  if (tiene("vista")) q.set("vista", f.vista);
  if (excel) q.set("excel", "1");
  return q.toString();
}

export function leerReporte<T>(r: ClaveReporte, f: FiltrosReporte, excel = false): Promise<T> {
  return apiFetch<T>(`${RUTA}/${r}?${consultaDe(r, f, excel)}`);
}

/**
 * Llave de tamaño de los reportes: "1 L" y "1 Lt" son el mismo (por mililitros); lo que no se lee,
 * por `claveTamano`. Normativa: `llaveTamano` de `reglas-reportes.ts` del backend.
 */
export function llaveTamano(volumen: string): string {
  const ml = mililitros(volumen);
  return ml !== null ? `ml:${ml}` : claveTamano(volumen);
}

export interface OpcionesReporte {
  vendedores: { id: string; nombre: string }[];
  usuarios: { id: string; nombre: string }[];
  presentaciones: { id: string; volumen: string; producto: string }[];
  productos: { id: string; nombre: string }[];
  causas: { id: string; nombre: string }[];
  vehiculos: { id: string; nombre: string }[];
  /** Nombres escritos a mano en Procesos (Vehículos). */
  nombres: string[];
}

export function leerOpciones(sucursal: string | null): Promise<OpcionesReporte> {
  const q = sucursal ? `?${new URLSearchParams({ sucursal }).toString()}` : "";
  return apiFetch<OpcionesReporte>(`${RUTA}/opciones${q}`);
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** '2026-11-09' → '09-nov'. */
export function fechaCorta(fecha: string): string {
  const [, mes, dia] = fecha.split("-");
  return `${dia}-${MESES[Number(mes) - 1]}`;
}

/** Entero redondeado; total 0 → null. */
export function porcentaje(parte: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((parte / total) * 100);
}

// ------------------------------------------------------------------ Ventas

export interface Total {
  piezas: number;
  montoCentavos: number;
}

export interface BloqueGeneral {
  /** 'TODAS' o el nombre de la sucursal. */
  sucursal: string;
  renglones: ({ fecha: string; volumen: string } & Total)[];
  total: Total;
}

export interface VentasGeneral {
  desde: string;
  hasta: string;
  bloques: BloqueGeneral[];
  tope: number | null;
}

export interface RenglonProducto extends Total {
  fecha: string;
  /** Solo con Todas. */
  sucursalCodigo: string | null;
  volumen: string;
  producto: string;
}

export interface VentasProducto {
  desde: string;
  hasta: string;
  dias: RenglonProducto[];
  totalRango: RenglonProducto[];
  total: Total;
  tope: number | null;
}

export interface NotaPorCliente {
  fecha: string;
  sucursalCodigo: string;
  vendedor: string;
  cliente: string;
  folio: string;
  piezasPorTamano: Record<string, number>;
  montoCentavos: number;
}

export interface VentasCliente {
  desde: string;
  hasta: string;
  tamanos: string[];
  notas: NotaPorCliente[];
  total: { piezasPorTamano: Record<string, number>; montoCentavos: number };
  tope: number | null;
}

// ---------------------------------------------------------------- Cobranza

export interface DiaCobranza {
  fecha: string;
  totalCentavos: number;
  contadoCentavos: number;
  creditoCentavos: number;
  vendedoresCentavos: number;
  administracionCentavos: number;
  efectivoCentavos: number;
  transferenciaCentavos: number;
}

export interface Cobranza {
  desde: string;
  hasta: string;
  /** 'Todas' o el nombre de la sucursal. */
  sucursal: string;
  dias: DiaCobranza[];
  total: Omit<DiaCobranza, "fecha">;
}

export interface ResumenCxc {
  sucursal: string;
  totalCentavos: number;
  sinVencerCentavos: number;
  vencidoCentavos: number;
}

export interface CuentasPorCobrar {
  fecha: string;
  filas: ResumenCxc[];
  total: ResumenCxc;
}

export interface NotaCxcDetallada {
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  cliente: string;
  vendedor: string;
  diasCredito: number | null;
  saldoCentavos: number;
  /** Positivo = vencida. */
  diasVencidos: number | null;
}

export interface CuentasPorCobrarDetallado {
  fecha: string;
  resumen: { filas: ResumenCxc[]; total: ResumenCxc };
  notas: NotaCxcDetallada[];
  totalSaldoCentavos: number;
  tope: number | null;
}

/** Una nota en cuenta perdida. `fecha` es la de la VENTA (no se guarda cuándo se marcó perdida). */
export interface RenglonCuentaPerdida {
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  cliente: string;
  /** 'Administración' cuando la nota no tiene vendedor. */
  vendedor: string;
  montoCentavos: number;
  /** Monto de la nota menos sus abonos vivos; nunca negativo. */
  perdidoCentavos: number;
}

export interface CuentasPerdidas {
  desde: string;
  hasta: string;
  renglones: RenglonCuentaPerdida[];
  total: { notas: number; montoCentavos: number; perdidoCentavos: number };
  tope: number | null;
}

// ---------------------------------------------------------------- Producto

export type OrigenMerma = "app" | "procesos" | "registro";

export interface RenglonMerma {
  id: string;
  origen: OrigenMerma;
  fecha: string;
  sucursalCodigo: string;
  cliente: string;
  usuario: string;
  recibida: string;
  cambiada: string;
  cantidad: number;
  causa: string;
}

export interface RenglonRetiro {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  producto: string;
  cantidad: number;
}

export interface RenglonPromocion {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  cliente: string;
  esProspecto: boolean;
  producto: string;
  presentacion: string;
  cantidad: number;
}

export interface RenglonConsumoDetallado {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  producto: string;
  presentacion: string;
  cantidad: number;
}

export interface RenglonConsumoResumido {
  fecha: string;
  sucursalCodigo: string;
  volumen: string;
  cantidad: number;
}

export type RenglonProduccionCompras = RenglonConsumoDetallado;

/** Respuesta común de Merma, Retiro, Promociones, Consumo y Producción/Compras. */
export interface ReporteProducto<T> {
  desde: string;
  hasta: string;
  renglones: T[];
  /** Suma de `cantidad` de todo lo leído. */
  total: number;
  tope: number | null;
}

// ---------------------------------------------------------------- Clientes

export interface RenglonProspecto {
  fecha: string;
  sucursalCodigo: string;
  /** Vendedor de la app, o '—' si lo capturó el portal. */
  usuario: string;
  nombre: string;
  /** Se dio de baja después: es historia y sale, marcado. */
  dadoDeBaja: boolean;
  encargado: string | null;
  telefono: string;
  comentario: string | null;
}

export interface RenglonCliente {
  fecha: string;
  sucursalCodigo: string;
  usuario: string | null;
  cliente: string;
  /** Se dio de baja después: es historia y sale, marcado. */
  dadoDeBaja: boolean;
  encargado: string | null;
  telefono: string;
  factura: boolean;
  diasCredito: number | null;
  domicilio: string | null;
  /** Solo cuando no hay domicilio y sí coordenada. */
  mapa: string | null;
  comentario: string | null;
}

/** Prospectos y Clientes: sin total. */
export interface ReporteLista<T> {
  desde: string;
  hasta: string;
  renglones: T[];
  tope: number | null;
}

/** Nombre de un prospecto o cliente; los dados de baja después salen marcados. */
export function nombreConBaja(nombre: string, dadoDeBaja: boolean): string {
  return dadoDeBaja ? `${nombre} (dado de baja)` : nombre;
}

// --------------------------------------------------------------- Vehículos

/** Km en DÉCIMAS enteras. */
export interface RenglonKmDetallado {
  fecha: string;
  sucursalCodigo: string;
  /** Vendedor, o el nombre escrito en Procesos. */
  usuario: string;
  vehiculo: string;
  kmInicialDecimas: number;
  kmFinalDecimas: number;
  recorridosDecimas: number;
}

export interface RenglonKmResumido {
  sucursalCodigo: string;
  vehiculo: string;
  kmInicialDecimas: number;
  kmFinalDecimas: number;
  recorridosDecimas: number;
  /** Entero, en km. */
  promedioDiario: number;
}

export interface Kilometraje<T> extends ReporteLista<T> {
  /** Días transcurridos: del 9 al 15 son 6. */
  dias: number;
}

export interface RenglonMantenimiento {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  vehiculo: string;
  comentario: string;
}
