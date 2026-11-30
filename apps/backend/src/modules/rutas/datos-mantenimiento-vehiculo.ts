import { RE_UUID } from './datos-visita';

/**
 * Forma de `datos` de la operacion `mantenimiento-vehiculo`: un comentario
 * general sobre la unidad (Mantenimiento Vehiculos, 2026-11-30). Puro, sin base.
 * Spec: docs/superpowers/specs/2026-11-30-mantenimiento-vehiculos-app-design.md
 */

/** Mismo tope que el check `ck_mantenimiento_vehiculo_comentario` (PR #183) y la tablet. */
export const MAX_COMENTARIO_MANTENIMIENTO = 300;

export interface MantenimientoNormalizado {
  vehiculoId: string;
  /** Ya recortado. */
  comentario: string;
}

export type ResultadoDatosMantenimiento =
  | { ok: true; valor: MantenimientoNormalizado }
  /** El `motivo` empieza por el campo: es lo que guarda la tablet en `sync_error`. */
  | { ok: false; motivo: string };

export function normalizarDatosMantenimiento(
  datos: unknown,
): ResultadoDatosMantenimiento {
  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    return { ok: false, motivo: 'datos: tiene que ser un objeto.' };
  }
  const { vehiculo_id: vehiculoId, comentario } = datos as Record<
    string,
    unknown
  >;
  if (typeof vehiculoId !== 'string' || !RE_UUID.test(vehiculoId)) {
    return { ok: false, motivo: 'vehiculo_id: tiene que ser un uuid.' };
  }
  const texto = typeof comentario === 'string' ? comentario.trim() : '';
  if (texto.length < 1 || texto.length > MAX_COMENTARIO_MANTENIMIENTO) {
    return {
      ok: false,
      motivo: `comentario: tiene que tener de 1 a ${MAX_COMENTARIO_MANTENIMIENTO} caracteres.`,
    };
  }
  return {
    ok: true,
    valor: { vehiculoId: vehiculoId.toLowerCase(), comentario: texto },
  };
}
