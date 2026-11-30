import { CODIGOS_RECHAZO } from './contrato';
import {
  CODIGO_POR_RAZON_MANTENIMIENTO,
  prepararMantenimientoVehiculo,
} from './despacho-mantenimiento-vehiculo';
import type { OperacionNormalizada } from './operaciones';

const VEHICULO = '7a1c9a7e-3b2f-4c8d-9e0a-1b2c3d4e5f40';

const op = (
  extra: Partial<OperacionNormalizada> = {},
): OperacionNormalizada => ({
  clave: 'c0ffee00-0000-4000-8000-000000000040',
  tipo: 'mantenimiento-vehiculo',
  fechaOperacion: '2026-11-30',
  ocurridoEn: '2026-11-30T18:40:00.000Z',
  clienteId: null,
  folio: null,
  datos: { vehiculo_id: VEHICULO, comentario: 'Le suenan las balatas' },
  ...extra,
});

describe('prepararMantenimientoVehiculo', () => {
  it('uno valido sale normalizado', () => {
    expect(prepararMantenimientoVehiculo(op())).toEqual({
      ok: true,
      mantenimiento: {
        vehiculoId: VEHICULO,
        comentario: 'Le suenan las balatas',
      },
    });
  });

  it.each([
    [{ folio: 'TJ261130AP01' }, /^folio: /],
    [{ clienteId: '0b7f5e2a-3c1d-4e8f-9a6b-1c2d3e4f5a6b' }, /^cliente_id: /],
    [{ clave: 'no-uuid' }, /^clave: /],
    [{ datos: { vehiculo_id: VEHICULO, comentario: '  ' } }, /^comentario: /],
  ])('rechaza %j como datos-invalidos', (extra, motivo) => {
    const r = prepararMantenimientoVehiculo(op(extra));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.codigo).toBe('datos-invalidos');
      expect(r.motivo).toMatch(motivo);
    }
  });

  it('cada razon tiene un codigo del contrato', () => {
    for (const codigo of Object.values(CODIGO_POR_RAZON_MANTENIMIENTO)) {
      expect(CODIGOS_RECHAZO).toContain(codigo);
    }
    expect(CODIGO_POR_RAZON_MANTENIMIENTO).toEqual({
      'vehiculo-inexistente': 'vehiculo-inexistente',
      'mantenimiento-id-ocupado': 'mantenimiento-id-ocupado',
    });
  });
});
