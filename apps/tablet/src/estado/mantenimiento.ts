import { MAX_COMENTARIO_MANTENIMIENTO } from '@/datos/repositorios/mantenimientos';
import type { ComentarioVehiculo } from '@/datos/tipos';

import { motivoDeRechazo, type EstadoPastilla } from './ruta-del-dia';

/**
 * Logica pura de la pantalla Mantenimiento Vehiculos: un comentario general
 * sobre la unidad de la jornada (sin monto ni estados).
 */

export const MAX_COMENTARIO = MAX_COMENTARIO_MANTENIMIENTO;

export type ValidacionComentario =
  | { ok: true; comentario: string }
  /** `motivo: null` = vacio: no se regaña, solo se apaga Grabar. */
  | { ok: false; motivo: string | null };

export function validarComentario(texto: string): ValidacionComentario {
  const comentario = texto.trim();
  if (comentario.length === 0) return { ok: false, motivo: null };
  if (comentario.length > MAX_COMENTARIO) {
    return { ok: false, motivo: `Máximo ${MAX_COMENTARIO} caracteres.` };
  }
  return { ok: true, comentario };
}

export function puedeGrabarComentario(e: {
  valido: boolean;
  hayJornada: boolean;
  guardando: boolean;
}): boolean {
  return e.valido && e.hayJornada && !e.guardando;
}

/** Estado de subida de un comentario propio; `null` si bajo del servidor. */
export function pastillaComentario(
  c: Pick<ComentarioVehiculo, 'syncEstado' | 'syncError'>,
): { texto: string; estado: EstadoPastilla; detalle: string | null } | null {
  switch (c.syncEstado) {
    case null:
      return null;
    case 'pendiente':
    case 'enviando':
      return { texto: 'por subir', estado: 'pendiente', detalle: null };
    case 'sincronizado':
      return { texto: 'subido', estado: 'listo', detalle: null };
    case 'error':
      return { texto: 'rechazado', estado: 'error', detalle: motivoDeRechazo(c.syncError) };
  }
}
