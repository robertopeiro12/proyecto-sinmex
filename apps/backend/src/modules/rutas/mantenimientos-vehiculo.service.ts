import { Injectable } from '@nestjs/common';
import type { Transaction } from 'kysely';
import type { DB } from '../../database/schema';
import type { MantenimientoNormalizado } from './datos-mantenimiento-vehiculo';
import { MantenimientoRechazado } from './mantenimiento-rechazado';
import { MantenimientosVehiculoRepository } from './mantenimientos-vehiculo.repository';

/** Lo que pone el sobre y el token: nunca el cuerpo. */
export interface ContextoMantenimiento {
  id: string;
  sucursalId: string;
  vendedorId: string;
  fechaOperacion: string;
  /** `ocurrido_en` del sobre. */
  registradoEn: string;
}

export interface EntidadMantenimiento {
  tabla: 'mantenimiento_vehiculo';
  id: string;
}

/** Comentarios de Mantenimiento Vehiculos que suben de la tablet. */
@Injectable()
export class MantenimientosVehiculoService {
  constructor(private readonly repo: MantenimientosVehiculoRepository) {}

  async registrar(
    m: MantenimientoNormalizado,
    ctx: ContextoMantenimiento,
    trx: Transaction<DB>,
  ): Promise<EntidadMantenimiento> {
    if (
      !(await this.repo.vehiculoDeLaSucursal(m.vehiculoId, ctx.sucursalId, trx))
    ) {
      throw new MantenimientoRechazado({
        razon: 'vehiculo-inexistente',
        motivo: 'El vehículo no existe o está dado de baja.',
      });
    }
    const id = await this.repo.insertar(
      {
        id: ctx.id,
        sucursalId: ctx.sucursalId,
        vehiculoId: m.vehiculoId,
        vendedorId: ctx.vendedorId,
        fecha: ctx.fechaOperacion,
        comentario: m.comentario,
        registradoEn: ctx.registradoEn,
      },
      trx,
    );
    if (id === null) {
      // Neutro a proposito, como `gasto-id-ocupado`.
      throw new MantenimientoRechazado({
        razon: 'mantenimiento-id-ocupado',
        motivo: 'El id de este comentario ya está ocupado. Avisa a la oficina.',
      });
    }
    return { tabla: 'mantenimiento_vehiculo', id };
  }
}
