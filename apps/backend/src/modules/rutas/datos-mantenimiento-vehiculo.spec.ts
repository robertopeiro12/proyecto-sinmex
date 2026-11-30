import {
  MAX_COMENTARIO_MANTENIMIENTO,
  normalizarDatosMantenimiento,
} from './datos-mantenimiento-vehiculo';

const VEHICULO = '7a1c9a7e-3b2f-4c8d-9e0a-1b2c3d4e5f40';

describe('normalizarDatosMantenimiento', () => {
  it('recorta el comentario', () => {
    expect(
      normalizarDatosMantenimiento({
        vehiculo_id: VEHICULO,
        comentario: '   balatas  ',
      }),
    ).toEqual({
      ok: true,
      valor: { vehiculoId: VEHICULO, comentario: 'balatas' },
    });
  });

  it('el tope es 500', () => {
    expect(MAX_COMENTARIO_MANTENIMIENTO).toBe(500);
    expect(
      normalizarDatosMantenimiento({
        vehiculo_id: VEHICULO,
        comentario: 'x'.repeat(500),
      }).ok,
    ).toBe(true);
  });

  it.each([
    [{ vehiculo_id: VEHICULO, comentario: '   ' }, /^comentario: /],
    [{ vehiculo_id: VEHICULO, comentario: 'x'.repeat(501) }, /^comentario: /],
    [{ vehiculo_id: VEHICULO, comentario: 5 }, /^comentario: /],
    [{ vehiculo_id: VEHICULO }, /^comentario: /],
    [{ vehiculo_id: 'no-es-uuid', comentario: 'ok' }, /^vehiculo_id: /],
    [null, /^datos: /],
    ['texto', /^datos: /],
  ])('rechaza %j', (datos, motivo) => {
    const r = normalizarDatosMantenimiento(datos);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(motivo);
  });
});
