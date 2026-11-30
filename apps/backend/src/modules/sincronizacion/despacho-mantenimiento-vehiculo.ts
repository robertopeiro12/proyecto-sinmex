import {
  normalizarDatosMantenimiento,
  type MantenimientoNormalizado,
} from '../rutas/datos-mantenimiento-vehiculo';
import type { RazonRechazoMantenimiento } from '../rutas/mantenimiento-rechazado';
import { RE_UUID } from '../rutas/datos-visita';
import type { CodigoRechazo } from './contrato';
import type { OperacionNormalizada, Rechazo } from './operaciones';

/**
 * La parte del despachador que es de Mantenimiento Vehiculos, en su propio
 * archivo para que `despacho.ts` se quede en un `case` corto por tipo. Puro.
 */

export type PreparacionMantenimiento =
  | { ok: true; mantenimiento: MantenimientoNormalizado }
  | ({ ok: false } & Rechazo);

export function prepararMantenimientoVehiculo(
  op: OperacionNormalizada,
): PreparacionMantenimiento {
  if (op.folio !== null) {
    return {
      ok: false,
      codigo: 'datos-invalidos',
      motivo: 'folio: un comentario de mantenimiento no lleva folio.',
    };
  }
  if (op.clienteId !== null) {
    return {
      ok: false,
      codigo: 'datos-invalidos',
      motivo: 'cliente_id: un comentario de mantenimiento no es de un cliente.',
    };
  }
  // La clave ES el id de la fila (uuid), como el gasto.
  if (!RE_UUID.test(op.clave)) {
    return {
      ok: false,
      codigo: 'datos-invalidos',
      motivo:
        'clave: debe ser un uuid; es el id con el que la tablet ya lo registró.',
    };
  }
  const r = normalizarDatosMantenimiento(op.datos);
  if (!r.ok) return { ok: false, codigo: 'datos-invalidos', motivo: r.motivo };
  return { ok: true, mantenimiento: r.valor };
}

/** Razon del dominio a codigo del contrato. Un `Record`: una razon nueva no compila sin codigo. */
export const CODIGO_POR_RAZON_MANTENIMIENTO: Record<
  RazonRechazoMantenimiento,
  CodigoRechazo
> = {
  'vehiculo-inexistente': 'vehiculo-inexistente',
  'mantenimiento-id-ocupado': 'mantenimiento-id-ocupado',
};
