import type { RepositorioMantenimientos } from '@/datos/repositorios/mantenimientos';

import type { DatosMantenimientoVehiculo, OperacionSaliente } from './contrato';
import type { FuenteOperaciones } from './motor';

/**
 * Mantenimiento Vehiculos: los comentarios sobre la unidad que faltan por
 * subir. La clave es el id local (el servidor lo adopta como id); el dia es el
 * de la captura y la hora viaja en `ocurrido_en`.
 */
export function fuenteMantenimientos(mantenimientos: RepositorioMantenimientos): FuenteOperaciones {
  return {
    tipo: 'mantenimiento-vehiculo',

    pendientes(): OperacionSaliente[] {
      return mantenimientos.pendientesDeSincronizar().map((m) => {
        const datos: DatosMantenimientoVehiculo = {
          vehiculo_id: m.vehiculo_id,
          comentario: m.comentario,
        };
        return {
          clave: m.id,
          tipo: 'mantenimiento-vehiculo',
          fecha_operacion: m.fecha,
          ocurrido_en: m.registrado_en,
          datos,
        };
      });
    },

    marcarSincronizada: (clave) => mantenimientos.marcarSincronizada(clave),
    marcarError: (clave, motivo) => mantenimientos.marcarError(clave, motivo),
  };
}
