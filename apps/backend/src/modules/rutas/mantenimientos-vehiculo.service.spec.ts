import type { Transaction } from 'kysely';
import type { DB } from '../../database/schema';
import { MantenimientoRechazado } from './mantenimiento-rechazado';
import {
  MantenimientosVehiculoService,
  type ContextoMantenimiento,
} from './mantenimientos-vehiculo.service';

const trx = {} as Transaction<DB>;

const ctx: ContextoMantenimiento = {
  id: 'c0ffee00-0000-4000-8000-000000000040',
  sucursalId: 'sucursal-tj',
  vendedorId: 'vendedor-1',
  fechaOperacion: '2026-11-30',
  registradoEn: '2026-11-30T18:40:00.000Z',
};
const m = { vehiculoId: 'vehiculo-1', comentario: 'Le suenan las balatas' };

function montar({
  deLaSucursal = true,
  idInsertado = ctx.id as string | null,
} = {}) {
  const repo = {
    vehiculoDeLaSucursal: jest.fn().mockResolvedValue(deLaSucursal),
    insertar: jest.fn().mockResolvedValue(idInsertado),
  };
  return { servicio: new MantenimientosVehiculoService(repo as never), repo };
}

describe('MantenimientosVehiculoService.registrar', () => {
  it('inserta con el dia del sobre y la hora de captura', async () => {
    const { servicio, repo } = montar();
    await expect(servicio.registrar(m, ctx, trx)).resolves.toEqual({
      tabla: 'mantenimiento_vehiculo',
      id: ctx.id,
    });
    expect(repo.vehiculoDeLaSucursal).toHaveBeenCalledWith(
      'vehiculo-1',
      'sucursal-tj',
      trx,
    );
    expect(repo.insertar).toHaveBeenCalledWith(
      {
        id: ctx.id,
        sucursalId: 'sucursal-tj',
        vehiculoId: 'vehiculo-1',
        vendedorId: 'vendedor-1',
        fecha: '2026-11-30',
        comentario: 'Le suenan las balatas',
        registradoEn: '2026-11-30T18:40:00.000Z',
      },
      trx,
    );
  });

  it('un vehiculo ajeno o dado de baja es vehiculo-inexistente', async () => {
    const { servicio, repo } = montar({ deLaSucursal: false });
    const error = await servicio
      .registrar(m, ctx, trx)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MantenimientoRechazado);
    expect((error as MantenimientoRechazado).razon).toBe(
      'vehiculo-inexistente',
    );
    expect(repo.insertar).not.toHaveBeenCalled();
  });

  it('un id ocupado es mantenimiento-id-ocupado', async () => {
    const { servicio } = montar({ idInsertado: null });
    const error = await servicio
      .registrar(m, ctx, trx)
      .catch((e: unknown) => e);
    expect((error as MantenimientoRechazado).razon).toBe(
      'mantenimiento-id-ocupado',
    );
  });
});
