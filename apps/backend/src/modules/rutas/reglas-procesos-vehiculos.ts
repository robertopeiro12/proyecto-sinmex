/**
 * Reglas de Operacion -> Procesos -> Kilometraje y Mantenimiento de Vehiculos
 * (pieza 2, PR B), sin base ni Nest. "Hoy en Tijuana" llega de fuera.
 * Spec: docs/superpowers/specs/2026-11-30-procesos-vehiculos-design.md (D2, D3).
 *
 * Lo que necesita la base (vehiculo y vendedor de la sucursal, ultimo km) lo
 * revisa el servicio.
 */
import {
  esFechaReal,
  MENSAJE_FECHA_FUTURA,
  MENSAJE_FECHA_INVALIDA,
} from '../produccion/reglas-comunes';

export const MAX_NOMBRE_QUIEN = 80;
export const MAX_COMENTARIO_MANTENIMIENTO = 500;
/** Tope de captura; la columna es `numeric(10,1)`. */
export const MAX_KM = 9_999_999.9;

export const MENSAJE_QUIEN =
  'Elige quién manejó el vehículo o escribe su nombre.';
export const MENSAJE_QUIEN_MANTENIMIENTO =
  'Elige quién lo reporta o escribe su nombre.';
export const MENSAJE_NOMBRE_LARGO = `El nombre no puede pasar de ${MAX_NOMBRE_QUIEN} caracteres.`;
export const MENSAJE_KM =
  'El kilometraje debe ser un número de 0 a 9,999,999.9, con un decimal a lo más.';
export const MENSAJE_KM_FINAL =
  'El km final no puede ser menor que el km inicial.';
export const MENSAJE_COMENTARIO_MANTENIMIENTO = 'Escribe el comentario.';
export const MENSAJE_COMENTARIO_LARGO = `El comentario no puede pasar de ${MAX_COMENTARIO_MANTENIMIENTO} caracteres.`;

interface EntradaComun {
  fecha: string;
  hoy: string;
  vehiculoId: string;
  vendedorId?: string | null;
  nombre?: string | null;
}

export interface EntradaKilometraje extends EntradaComun {
  kmInicial: number;
  kmFinal: number;
}

export interface EntradaMantenimiento extends EntradaComun {
  comentario: string;
}

/** Vendedor o nombre, uno y solo uno; ids en minusculas. */
interface ComunLimpio {
  fecha: string;
  vehiculoId: string;
  vendedorId: string | null;
  nombre: string | null;
}

export interface KilometrajeLimpio extends ComunLimpio {
  kmInicial: number;
  kmFinal: number;
}

export interface MantenimientoLimpio extends ComunLimpio {
  comentario: string;
}

type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

/** Un nombre escrito: sin espacios de mas (ni en medio). */
export function limpiarNombre(nombre: string | null | undefined): string {
  return (nombre ?? '').replace(/\s+/g, ' ').trim();
}

function comun(e: EntradaComun, sinQuien: string): Resultado<ComunLimpio> {
  if (!esFechaReal(e.fecha))
    return { ok: false, error: MENSAJE_FECHA_INVALIDA };
  if (e.fecha > e.hoy) return { ok: false, error: MENSAJE_FECHA_FUTURA };
  // Con vendedor, el nombre se ignora.
  const vendedorId = e.vendedorId ? e.vendedorId.toLowerCase() : null;
  const nombre = vendedorId === null ? limpiarNombre(e.nombre) : '';
  if (vendedorId === null && nombre === '')
    return { ok: false, error: sinQuien };
  if (nombre.length > MAX_NOMBRE_QUIEN)
    return { ok: false, error: MENSAJE_NOMBRE_LARGO };
  return {
    ok: true,
    valor: {
      fecha: e.fecha,
      vehiculoId: e.vehiculoId.toLowerCase(),
      vendedorId,
      nombre: vendedorId === null ? nombre : null,
    },
  };
}

const esKm = (n: unknown): n is number =>
  typeof n === 'number' &&
  Number.isFinite(n) &&
  n >= 0 &&
  n <= MAX_KM &&
  Math.abs(n * 10 - Math.round(n * 10)) < 1e-6;

export function validarKilometraje(
  e: EntradaKilometraje,
): Resultado<KilometrajeLimpio> {
  const c = comun(e, MENSAJE_QUIEN);
  if (!c.ok) return c;
  if (!esKm(e.kmInicial) || !esKm(e.kmFinal))
    return { ok: false, error: MENSAJE_KM };
  if (e.kmFinal < e.kmInicial) return { ok: false, error: MENSAJE_KM_FINAL };
  return {
    ok: true,
    valor: { ...c.valor, kmInicial: e.kmInicial, kmFinal: e.kmFinal },
  };
}

export function validarMantenimiento(
  e: EntradaMantenimiento,
): Resultado<MantenimientoLimpio> {
  const c = comun(e, MENSAJE_QUIEN_MANTENIMIENTO);
  if (!c.ok) return c;
  const comentario = e.comentario.trim();
  if (comentario === '')
    return { ok: false, error: MENSAJE_COMENTARIO_MANTENIMIENTO };
  if (comentario.length > MAX_COMENTARIO_MANTENIMIENTO)
    return { ok: false, error: MENSAJE_COMENTARIO_LARGO };
  return { ok: true, valor: { ...c.valor, comentario } };
}

/** El ultimo registro de un vehiculo hasta un dia (app o portal). */
export interface UltimoKm {
  km: number;
  /** `AAAA-MM-DD`. */
  fecha: string;
  quien: string;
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

/** 101648 -> "101,648"; 101648.5 -> "101,648.5". */
export function kmTexto(km: number): string {
  return km.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export function mensajeKmMenor(vehiculo: string, u: UltimoKm): string {
  const [, mes, dia] = u.fecha.split('-').map(Number);
  return `El último kilometraje de ${vehiculo} es ${kmTexto(u.km)} (${dia} ${MESES[mes - 1]}, ${u.quien}); el inicial no puede ser menor.`;
}
