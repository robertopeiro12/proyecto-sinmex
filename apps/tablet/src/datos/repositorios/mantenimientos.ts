import type { MantenimientoVehiculoPull } from '@/sincronizacion/contrato';
import type { BaseDatos } from '../base-datos';
import type { ComentarioVehiculo } from '../tipos';
import type { RepositorioCatalogos } from './catalogos';
import { enTransaccion, type DepsRepositorio } from './deps';

/** Mismo tope que el servidor y el check de Postgres (`mantenimiento_vehiculo`, PR #183). */
export const MAX_COMENTARIO_MANTENIMIENTO = 300;

/** Cuantos comentarios de la unidad muestra la pantalla. */
export const RECIENTES_POR_VEHICULO = 10;

/** Error de regla de negocio del comentario (no un fallo tecnico de SQLite). */
export class ErrorMantenimiento extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ErrorMantenimiento';
  }
}

export interface DatosRegistroMantenimiento {
  vendedorId: string;
  comentario: string;
}

/** Fila local de `mantenimiento_vehiculo` (la cola de subida). */
export interface FilaMantenimiento {
  id: string;
  vendedor_id: string;
  vehiculo_id: string;
  fecha: string;
  comentario: string;
  registrado_en: string;
  sync_estado: ComentarioVehiculo['syncEstado'] & string;
  sync_error: string | null;
  sincronizado_en: string | null;
}

/**
 * Reemplaza la copia bajada por la coleccion del pull. `undefined` (servidor
 * anterior) no toca nada. Devuelve cuantas filas cambiaron (0 si llego lo
 * mismo), para que `guardarSnapshot` no avise de un cambio que no hubo.
 * Sin transaccion propia: corre dentro de la de `guardarSnapshot`.
 */
export function aplicarSnapshotMantenimientos(
  bd: BaseDatos,
  filas: MantenimientoVehiculoPull[] | undefined,
): number {
  if (filas === undefined) return 0;
  const clave = (f: MantenimientoVehiculoPull) =>
    [f.id, f.vehiculo_id, f.fecha, f.comentario, f.autor, f.registrado_en].join('\u0000');
  const antes = bd
    .getAllSync<MantenimientoVehiculoPull>(
      'select id, vehiculo_id, fecha, comentario, autor, registrado_en from mantenimiento_vehiculo_bajado',
    )
    .map(clave)
    .sort();
  const despues = filas.map(clave).sort();
  if (antes.length === despues.length && antes.every((c, i) => c === despues[i])) return 0;

  bd.runSync('delete from mantenimiento_vehiculo_bajado');
  for (const f of filas) {
    bd.runSync(
      `insert or replace into mantenimiento_vehiculo_bajado (id, vehiculo_id, fecha, comentario, autor, registrado_en)
       values ($id, $vehiculo_id, $fecha, $comentario, $autor, $registrado_en)`,
      {
        $id: f.id,
        $vehiculo_id: f.vehiculo_id,
        $fecha: f.fecha,
        $comentario: f.comentario,
        $autor: f.autor,
        $registrado_en: f.registrado_en,
      },
    );
  }
  return Math.max(filas.length, 1);
}

export type RepositorioMantenimientos = ReturnType<typeof crearRepositorioMantenimientos>;

/**
 * Mantenimiento Vehiculos: grabar un comentario sobre la unidad de la jornada
 * de hoy, la lista de la unidad y la cola de subida. Un comentario grabado no se
 * edita ni se borra en la app. A diferencia del gasto, **se puede comentar con
 * el dia cerrado** (no es dinero ni toca el corte); sin jornada de hoy, no.
 */
export function crearRepositorioMantenimientos(
  { bd, reloj, generarId }: DepsRepositorio,
  { catalogos }: { catalogos: RepositorioCatalogos },
) {
  const repo = {
    /** @throws {ErrorMantenimiento} sin jornada de hoy o con el comentario vacio o largo. */
    registrar(datos: DatosRegistroMantenimiento): ComentarioVehiculo {
      const jornada = bd.getFirstSync<{ vehiculo_id: string }>(
        'select vehiculo_id from jornada where vendedor_id = $vendedor_id and fecha = $fecha',
        { $vendedor_id: datos.vendedorId, $fecha: reloj.hoy() },
      );
      if (!jornada) {
        throw new ErrorMantenimiento('Empieza tu ruta para anotar un comentario.');
      }
      const comentario = datos.comentario.trim();
      if (comentario.length === 0) {
        throw new ErrorMantenimiento('Escribe el comentario.');
      }
      if (comentario.length > MAX_COMENTARIO_MANTENIMIENTO) {
        throw new ErrorMantenimiento(
          `El comentario no puede pasar de ${MAX_COMENTARIO_MANTENIMIENTO} caracteres.`,
        );
      }

      const id = generarId();
      enTransaccion(bd, () => {
        bd.runSync(
          `insert into mantenimiento_vehiculo (id, vendedor_id, vehiculo_id, fecha, comentario, registrado_en, sync_estado)
           values ($id, $vendedor_id, $vehiculo_id, $fecha, $comentario, $registrado_en, 'pendiente')`,
          {
            $id: id,
            $vendedor_id: datos.vendedorId,
            $vehiculo_id: jornada.vehiculo_id,
            $fecha: reloj.hoy(),
            $comentario: comentario,
            $registrado_en: reloj.ahora(),
          },
        );
      });

      try {
        catalogos.publicarCambio();
      } catch {
        // Avisar es cortesia para las pantallas abiertas; el comentario ya se grabo.
      }

      const grabado = repo.recientesDeVehiculo(jornada.vehiculo_id, Infinity).find((c) => c.id === id);
      if (!grabado) throw new ErrorMantenimiento('No se pudo leer el comentario recién grabado.');
      return grabado;
    },

    /**
     * Los mas recientes de la unidad: bajados del servidor + capturados aqui,
     * sin repetir id. Gana el propio mientras no este `sincronizado` (asi se ve
     * su estado de subida); ya subido, gana el bajado.
     */
    recientesDeVehiculo(
      vehiculoId: string,
      limite: number = RECIENTES_POR_VEHICULO,
    ): ComentarioVehiculo[] {
      const propios = bd
        .getAllSync<FilaMantenimiento & { autor: string | null }>(
          `select m.*, v.nombre as autor from mantenimiento_vehiculo m
             left join vendedor v on v.id = m.vendedor_id
            where m.vehiculo_id = $vehiculo_id`,
          { $vehiculo_id: vehiculoId },
        )
        .map(
          (f): ComentarioVehiculo => ({
            id: f.id,
            vehiculoId: f.vehiculo_id,
            fecha: f.fecha,
            comentario: f.comentario,
            autor: f.autor ?? '',
            registradoEn: f.registrado_en,
            syncEstado: f.sync_estado,
            syncError: f.sync_error,
          }),
        );
      const bajados = bd
        .getAllSync<MantenimientoVehiculoPull>(
          'select * from mantenimiento_vehiculo_bajado where vehiculo_id = $vehiculo_id',
          { $vehiculo_id: vehiculoId },
        )
        .map(
          (f): ComentarioVehiculo => ({
            id: f.id,
            vehiculoId: f.vehiculo_id,
            fecha: f.fecha,
            comentario: f.comentario,
            autor: f.autor,
            registradoEn: f.registrado_en,
            syncEstado: null,
            syncError: null,
          }),
        );

      const porId = new Map<string, ComentarioVehiculo>();
      for (const b of bajados) porId.set(b.id, b);
      for (const p of propios) {
        if (!porId.has(p.id) || p.syncEstado !== 'sincronizado') porId.set(p.id, p);
      }
      return [...porId.values()]
        .sort((a, b) =>
          a.fecha !== b.fecha
            ? b.fecha.localeCompare(a.fecha)
            : b.registradoEn.localeCompare(a.registradoEn),
        )
        .slice(0, limite);
    },

    /** Lo que falta por subir, incluidos los rechazados: se reintentan con la misma clave. */
    pendientesDeSincronizar(): FilaMantenimiento[] {
      return bd.getAllSync<FilaMantenimiento>(
        `select * from mantenimiento_vehiculo where sync_estado in ('pendiente', 'error')
          order by fecha, registrado_en, rowid`,
      );
    },

    marcarSincronizada(id: string): void {
      bd.runSync(
        `update mantenimiento_vehiculo set sync_estado = 'sincronizado', sincronizado_en = $en, sync_error = null
          where id = $id`,
        { $en: reloj.ahora(), $id: id },
      );
    },

    marcarError(id: string, motivo: string): void {
      bd.runSync(
        `update mantenimiento_vehiculo set sync_estado = 'error', sync_error = $motivo where id = $id`,
        { $motivo: motivo, $id: id },
      );
    },

    /** Reemplaza la copia bajada (fuera de `guardarSnapshot`; en pruebas). */
    aplicarBajados(filas: MantenimientoVehiculoPull[]): number {
      return enTransaccion(bd, () => aplicarSnapshotMantenimientos(bd, filas));
    },
  };
  return repo;
}
