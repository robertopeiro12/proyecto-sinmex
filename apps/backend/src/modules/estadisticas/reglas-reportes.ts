import { BadRequestException } from '@nestjs/common';
import {
  claveTamano,
  compararTamano,
  mililitros,
} from '../produccion/reglas-corte';

/** "1 L" y "1 Lt" son el mismo tamaño: se agrupa por mililitros si se leen. */
export function llaveTamano(volumen: string): string {
  const ml = mililitros(volumen);
  return ml !== null ? `ml:${ml}` : claveTamano(volumen);
}

/**
 * Reglas puras de los reportes fijos del Módulo de Información. Sin base de
 * datos: los repositorios leen y estas funciones agrupan y suman. Los tipos se
 * duplican en el portal (`apps/portal/src/lib/reportes-informacion.ts`): si cambias uno, cambia el otro.
 */

/** Texto de las ventas y cobros sin vendedor. */
export const ADMINISTRACION = 'Administración';
export const TOPE_PANTALLA = 5000;
export const TOPE_EXCEL = 50000;

export type Persona =
  | { tipo: 'vendedor'; id: string }
  | { tipo: 'usuario'; id: string }
  /** Un nombre escrito a mano en Procesos (reportes de Vehículos). */
  | { tipo: 'nombre'; nombre: string };

export interface ConsultaReporte {
  desde: string;
  hasta: string;
  /** `null` = todas. */
  sucursalCodigo: string | null;
  /** Id de vendedor, o 'administracion' (ventas sin vendedor). */
  vendedor: string | null;
  persona: Persona | null;
  clienteId: string | null;
  /** Reportes de Vehículos; `null` = todos. */
  vehiculoId: string | null;
  /** `null` = todos. */
  presentaciones: string[] | null;
  productos: string[] | null;
  causas: string[] | null;
  excel: boolean;
}

const RE_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 'a,b' → ['a','b']; ausente o vacío → null (todos); un no-uuid → 400. */
export function listaIds(crudo: string | undefined): string[] | null {
  if (crudo === undefined || crudo.trim() === '') return null;
  const ids = crudo.split(',').map((x) => x.trim());
  if (ids.some((x) => !RE_UUID.test(x))) {
    throw new BadRequestException(
      'Uno de los filtros de la lista no es válido.',
    );
  }
  return ids;
}

/** 'v:<uuid>' (vendedor) o 'u:<uuid>' (usuario); ausente → null; otro → 400. */
export function interpretarPersona(crudo: string | undefined): Persona | null {
  if (crudo === undefined || crudo.trim() === '') return null;
  const escrito = /^n:(.{1,80})$/.exec(crudo.trim());
  if (escrito) return { tipo: 'nombre', nombre: escrito[1].trim() };
  const m = /^([vu]):(.+)$/.exec(crudo.trim());
  if (!m || !RE_UUID.test(m[2])) {
    throw new BadRequestException('La persona elegida no es válida.');
  }
  return { tipo: m[1] === 'v' ? 'vendedor' : 'usuario', id: m[2] };
}

/** El tope de la pantalla o el del Excel. */
export function topeDe(excel: boolean): number {
  return excel ? TOPE_EXCEL : TOPE_PANTALLA;
}

/** Pasado el tope no se devuelven renglones: el portal pide acotar el rango. */
export function aplicarTope<T>(
  filas: T[],
  excel: boolean,
): { renglones: T[]; tope: number | null } {
  const tope = topeDe(excel);
  if (filas.length > tope) return { renglones: [], tope };
  return { renglones: filas, tope: null };
}

/** Entero redondeado; total 0 → null. */
export function porcentaje(parte: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((parte / total) * 100);
}

const MESES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

/** '2026-11-09' → '09-nov'. */
export function fechaCorta(fecha: string): string {
  const [, mes, dia] = fecha.split('-');
  return `${dia}-${MESES[Number(mes) - 1]}`;
}

/** "Cebada 500 ml × 2, Jamaica 500 ml × 2"; sin líneas → 'N/A'. */
export function textoLineas(
  l: { producto: string; volumen: string; piezas: number }[],
): string {
  if (l.length === 0) return 'N/A';
  return [...l]
    .sort(
      (a, b) =>
        a.producto.localeCompare(b.producto, 'es') ||
        compararTamano(a.volumen, b.volumen),
    )
    .map((x) => `${x.producto} ${x.volumen} × ${x.piezas}`)
    .join(', ');
}

// ---------------------------------------------------------------- Ventas

/**
 * Lo vendido de una presentación en un día y sucursal (ya sumado en SQL). Es
 * lo que leen Ventas en General y por Producto; por Cliente necesita la nota.
 */
export interface SumaVenta {
  fecha: string;
  sucursalCodigo: string;
  presentacionId: string;
  productoId: string;
  producto: string;
  volumen: string;
  piezas: number;
  montoCentavos: number;
}

/** Una (nota, presentación): la de Ventas por Cliente. */
export interface LineaVenta extends SumaVenta {
  ventaNotaId: string;
  folio: string;
  cliente: string;
  vendedor: string | null;
}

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

function sumar(t: Total, l: { piezas: number; montoCentavos: number }): void {
  t.piezas += l.piezas;
  t.montoCentavos += l.montoCentavos;
}

function bloque(sucursal: string, lineas: SumaVenta[]): BloqueGeneral {
  const mapa = new Map<string, { fecha: string; volumen: string } & Total>();
  const total: Total = { piezas: 0, montoCentavos: 0 };
  for (const l of lineas) {
    const k = `${l.fecha}|${llaveTamano(l.volumen)}`;
    let r = mapa.get(k);
    if (!r) {
      r = { fecha: l.fecha, volumen: l.volumen, piezas: 0, montoCentavos: 0 };
      mapa.set(k, r);
    }
    sumar(r, l);
    sumar(total, l);
  }
  const renglones = [...mapa.values()].sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) || compararTamano(a.volumen, b.volumen),
  );
  return { sucursal, renglones, total };
}

/** Renglón por (día, tamaño). Con `todas`: TODAS y luego cada sucursal con ventas. */
export function ventasEnGeneral(
  lineas: SumaVenta[],
  nombres: Record<string, string>,
  todas: boolean,
): BloqueGeneral[] {
  const porSucursal = new Map<string, SumaVenta[]>();
  for (const l of lineas) {
    const g = porSucursal.get(l.sucursalCodigo) ?? [];
    g.push(l);
    porSucursal.set(l.sucursalCodigo, g);
  }
  const bloques = [...porSucursal.entries()]
    .map(([codigo, ls]) => bloque(nombres[codigo] ?? codigo, ls))
    .sort((a, b) => a.sucursal.localeCompare(b.sucursal, 'es'));
  return todas ? [bloque('TODAS', lineas), ...bloques] : bloques;
}

export interface RenglonProducto extends Total {
  fecha: string;
  sucursalCodigo: string | null;
  volumen: string;
  producto: string;
}

export function ventasPorProducto(
  lineas: SumaVenta[],
  todas: boolean,
): { dias: RenglonProducto[]; totalRango: RenglonProducto[]; total: Total } {
  const dias = new Map<string, RenglonProducto>();
  const rango = new Map<string, RenglonProducto>();
  const total: Total = { piezas: 0, montoCentavos: 0 };
  for (const l of lineas) {
    const suc = todas ? l.sucursalCodigo : null;
    const kProd = `${llaveTamano(l.volumen)}|${l.productoId}`;
    const kDia = `${l.fecha}|${suc ?? ''}|${kProd}`;
    let d = dias.get(kDia);
    if (!d) {
      d = {
        fecha: l.fecha,
        sucursalCodigo: suc,
        volumen: l.volumen,
        producto: l.producto,
        piezas: 0,
        montoCentavos: 0,
      };
      dias.set(kDia, d);
    }
    let r = rango.get(kProd);
    if (!r) {
      r = {
        fecha: '',
        sucursalCodigo: null,
        volumen: l.volumen,
        producto: l.producto,
        piezas: 0,
        montoCentavos: 0,
      };
      rango.set(kProd, r);
    }
    sumar(d, l);
    sumar(r, l);
    sumar(total, l);
  }
  const porTamanoProducto = (a: RenglonProducto, b: RenglonProducto) =>
    compararTamano(a.volumen, b.volumen) ||
    a.producto.localeCompare(b.producto, 'es');
  return {
    dias: [...dias.values()].sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) ||
        (a.sucursalCodigo ?? '').localeCompare(b.sucursalCodigo ?? '') ||
        porTamanoProducto(a, b),
    ),
    totalRango: [...rango.values()].sort(porTamanoProducto),
    total,
  };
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

export function ventasPorCliente(lineas: LineaVenta[]): {
  tamanos: string[];
  notas: NotaPorCliente[];
  total: { piezasPorTamano: Record<string, number>; montoCentavos: number };
} {
  // clave de tamaño → texto del primero que se vio
  const textos = new Map<string, string>();
  for (const l of lineas) {
    const k = llaveTamano(l.volumen);
    if (!textos.has(k)) textos.set(k, l.volumen);
  }
  const tamanos = [...textos.values()].sort(compararTamano);

  const notas = new Map<string, NotaPorCliente>();
  const total = {
    piezasPorTamano: {} as Record<string, number>,
    montoCentavos: 0,
  };
  for (const l of lineas) {
    let n = notas.get(l.ventaNotaId);
    if (!n) {
      n = {
        fecha: l.fecha,
        sucursalCodigo: l.sucursalCodigo,
        vendedor: l.vendedor ?? ADMINISTRACION,
        cliente: l.cliente,
        folio: l.folio,
        piezasPorTamano: {},
        montoCentavos: 0,
      };
      notas.set(l.ventaNotaId, n);
    }
    const t = textos.get(llaveTamano(l.volumen))!;
    n.piezasPorTamano[t] = (n.piezasPorTamano[t] ?? 0) + l.piezas;
    n.montoCentavos += l.montoCentavos;
    total.piezasPorTamano[t] = (total.piezasPorTamano[t] ?? 0) + l.piezas;
    total.montoCentavos += l.montoCentavos;
  }
  return {
    tamanos,
    notas: [...notas.values()].sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) ||
        a.sucursalCodigo.localeCompare(b.sucursalCodigo) ||
        a.vendedor.localeCompare(b.vendedor, 'es') ||
        a.cliente.localeCompare(b.cliente, 'es') ||
        a.folio.localeCompare(b.folio),
    ),
    total,
  };
}

// -------------------------------------------------------------- Cobranza

export interface MovCobranza {
  fecha: string;
  tipo: 'contado' | 'credito';
  conVendedor: boolean;
  metodo: 'efectivo' | 'transferencia' | 'cheque';
  montoCentavos: number;
}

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

function diaVacio(fecha: string): DiaCobranza {
  return {
    fecha,
    totalCentavos: 0,
    contadoCentavos: 0,
    creditoCentavos: 0,
    vendedoresCentavos: 0,
    administracionCentavos: 0,
    efectivoCentavos: 0,
    transferenciaCentavos: 0,
  };
}

function acumular(d: Omit<DiaCobranza, 'fecha'>, m: MovCobranza): void {
  d.totalCentavos += m.montoCentavos;
  if (m.tipo === 'contado') d.contadoCentavos += m.montoCentavos;
  else d.creditoCentavos += m.montoCentavos;
  if (m.conVendedor) d.vendedoresCentavos += m.montoCentavos;
  else d.administracionCentavos += m.montoCentavos;
  // El cheque se cuenta con la transferencia (no es efectivo).
  if (m.metodo === 'efectivo') d.efectivoCentavos += m.montoCentavos;
  else d.transferenciaCentavos += m.montoCentavos;
}

export function cobranzaPorDia(m: MovCobranza[]): {
  dias: DiaCobranza[];
  total: Omit<DiaCobranza, 'fecha'>;
} {
  const mapa = new Map<string, DiaCobranza>();
  const { fecha: _f, ...total } = diaVacio('');
  void _f;
  for (const x of m) {
    let d = mapa.get(x.fecha);
    if (!d) {
      d = diaVacio(x.fecha);
      mapa.set(x.fecha, d);
    }
    acumular(d, x);
    acumular(total, x);
  }
  return {
    dias: [...mapa.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    total,
  };
}

// ------------------------------------------------------ Cuentas por cobrar

export interface NotaAlCierre {
  sucursalCodigo: string;
  fecha: string;
  plazoDias: number | null;
  saldoCentavos: number;
}

export interface ResumenCxc {
  sucursal: string;
  totalCentavos: number;
  sinVencerCentavos: number;
  vencidoCentavos: number;
}

function diasEntre(a: string, b: string): number {
  const f = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((f(b) - f(a)) / 86_400_000);
}

/** corte − fecha − plazo (negativo = aún no vence); plazo null → null. */
export function diasVencidos(
  fecha: string,
  plazoDias: number | null,
  corte: string,
): number | null {
  if (plazoDias === null) return null;
  return diasEntre(fecha, corte) - plazoDias;
}

/** Vencida si el corte es posterior a fecha + plazo; plazo null = sin vencer. */
export function resumenCxc(
  notas: NotaAlCierre[],
  corte: string,
  nombres: Record<string, string>,
  todas: boolean,
): { filas: ResumenCxc[]; total: ResumenCxc } {
  void todas; // una fila por sucursal con saldo, en ambos casos
  const mapa = new Map<string, ResumenCxc>();
  const total: ResumenCxc = {
    sucursal: 'Total',
    totalCentavos: 0,
    sinVencerCentavos: 0,
    vencidoCentavos: 0,
  };
  for (const n of notas) {
    let f = mapa.get(n.sucursalCodigo);
    if (!f) {
      f = {
        sucursal: nombres[n.sucursalCodigo] ?? n.sucursalCodigo,
        totalCentavos: 0,
        sinVencerCentavos: 0,
        vencidoCentavos: 0,
      };
      mapa.set(n.sucursalCodigo, f);
    }
    const dv = diasVencidos(n.fecha, n.plazoDias, corte);
    const vencida = dv !== null && dv > 0;
    for (const t of [f, total]) {
      t.totalCentavos += n.saldoCentavos;
      if (vencida) t.vencidoCentavos += n.saldoCentavos;
      else t.sinVencerCentavos += n.saldoCentavos;
    }
  }
  return {
    filas: [...mapa.values()].sort((a, b) =>
      a.sucursal.localeCompare(b.sucursal, 'es'),
    ),
    total,
  };
}
