import { Inject, Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import { DB_CONNECTION, type Database } from '../../database/database.tokens';
import type { DB } from '../../database/schema';

export interface NuevoMantenimiento {
  id: string;
  sucursalId: string;
  vehiculoId: string;
  vendedorId: string;
  /** 'AAAA-MM-DD' del sobre. */
  fecha: string;
  comentario: string;
  registradoEn: string;
}

@Injectable()
export class MantenimientosVehiculoRepository {
  constructor(@Inject(DB_CONNECTION) private readonly db: Database) {}

  /** Mismo filtro que la jornada (T-38): de la sucursal y vivo; `activo` no importa. */
  async vehiculoDeLaSucursal(
    vehiculoId: string,
    sucursalId: string,
    trx: Transaction<DB>,
  ): Promise<boolean> {
    const fila = await trx
      .selectFrom('vehiculo')
      .select('id')
      .where('id', '=', vehiculoId)
      .where('sucursal_id', '=', sucursalId)
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    return fila !== undefined;
  }

  /**
   * Inserta, o devuelve `null` si el id ya estaba ocupado. `on conflict do nothing`
   * y no atrapar el `23505`: un unique_violation aborta la transaccion (T-16, D10).
   */
  async insertar(
    nuevo: NuevoMantenimiento,
    trx: Transaction<DB>,
  ): Promise<string | null> {
    const fila = await trx
      .insertInto('mantenimiento_vehiculo')
      .values({
        id: nuevo.id,
        sucursal_id: nuevo.sucursalId,
        vehiculo_id: nuevo.vehiculoId,
        vendedor_id: nuevo.vendedorId,
        fecha: nuevo.fecha,
        comentario: nuevo.comentario,
        // De la app: lleva vendedor, sin `nombre` escrito ni usuario que capture
        // (`ck_mantenimiento_vehiculo_quien` / `_capturo`, PR #183). La hora de
        // la captura en la tablet, para que el orden sea el real aunque suba tarde.
        created_at: nuevo.registradoEn,
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .returning('id')
      .executeTakeFirst();
    return fila?.id ?? null;
  }
}
