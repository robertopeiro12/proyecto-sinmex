import {
  MENSAJE_COMENTARIO_LARGO,
  MENSAJE_COMENTARIO_MANTENIMIENTO,
  MENSAJE_KM,
  MENSAJE_KM_FINAL,
  MENSAJE_NOMBRE_LARGO,
  MENSAJE_QUIEN,
  MENSAJE_QUIEN_MANTENIMIENTO,
  kmTexto,
  mensajeKmMenor,
  validarKilometraje,
  validarMantenimiento,
} from './reglas-procesos-vehiculos';

const VEH = 'AAAAAAAA-0000-4000-8000-000000000001';
const VEN = 'BBBBBBBB-0000-4000-8000-000000000001';
const base = { fecha: '2026-11-30', hoy: '2026-11-30', vehiculoId: VEH };
const km = { ...base, nombre: 'Brayan', kmInicial: 100, kmFinal: 120.5 };
const error = (r: { ok: boolean; error?: string }) => r.error;

describe('validarKilometraje', () => {
  it('limpia ids y el nombre', () => {
    expect(validarKilometraje({ ...km, nombre: '  Brayan   Chofer ' })).toEqual(
      {
        ok: true,
        valor: {
          fecha: '2026-11-30',
          vehiculoId: VEH.toLowerCase(),
          vendedorId: null,
          nombre: 'Brayan Chofer',
          kmInicial: 100,
          kmFinal: 120.5,
        },
      },
    );
  });
  it('con vendedor ignora el nombre', () => {
    expect(validarKilometraje({ ...km, vendedorId: VEN })).toMatchObject({
      valor: { vendedorId: VEN.toLowerCase(), nombre: null },
    });
  });
  it('exige quien y acota el nombre', () => {
    expect(error(validarKilometraje({ ...km, nombre: '  ' }))).toBe(
      MENSAJE_QUIEN,
    );
    expect(error(validarKilometraje({ ...km, nombre: 'a'.repeat(81) }))).toBe(
      MENSAJE_NOMBRE_LARGO,
    );
  });
  it('fecha real y no futura', () => {
    expect(validarKilometraje({ ...km, fecha: '2026-02-30' }).ok).toBe(false);
    expect(validarKilometraje({ ...km, fecha: '2026-12-01' }).ok).toBe(false);
  });
  it.each([-1, 10.25, Number.NaN, 10_000_000])('rechaza km %p', (n) => {
    expect(error(validarKilometraje({ ...km, kmInicial: n }))).toBe(MENSAJE_KM);
  });
  it('acepta un decimal que no es exacto en binario', () => {
    expect(
      validarKilometraje({ ...km, kmInicial: 101648.3, kmFinal: 101648.7 }).ok,
    ).toBe(true);
  });
  it('final igual pasa, menor no', () => {
    expect(validarKilometraje({ ...km, kmFinal: 100 }).ok).toBe(true);
    expect(error(validarKilometraje({ ...km, kmFinal: 99.9 }))).toBe(
      MENSAJE_KM_FINAL,
    );
  });
});

describe('validarMantenimiento', () => {
  const m = { ...base, nombre: 'Brayan', comentario: ' Balatas ' };
  it('recorta el comentario', () => {
    expect(validarMantenimiento(m)).toMatchObject({
      valor: { comentario: 'Balatas', nombre: 'Brayan' },
    });
  });
  it('exige comentario y quien', () => {
    expect(error(validarMantenimiento({ ...m, comentario: ' ' }))).toBe(
      MENSAJE_COMENTARIO_MANTENIMIENTO,
    );
    expect(
      error(validarMantenimiento({ ...m, comentario: 'a'.repeat(301) })),
    ).toBe(MENSAJE_COMENTARIO_LARGO);
    expect(error(validarMantenimiento({ ...m, nombre: null }))).toBe(
      MENSAJE_QUIEN_MANTENIMIENTO,
    );
  });
});

describe('textos', () => {
  it('kmTexto', () => {
    expect(kmTexto(101648)).toBe('101,648');
    expect(kmTexto(101648.5)).toBe('101,648.5');
  });
  it('mensajeKmMenor', () => {
    expect(
      mensajeKmMenor('Isuzu', {
        km: 101648,
        fecha: '2026-11-08',
        quien: 'Ana',
      }),
    ).toBe(
      'El último kilometraje de Isuzu es 101,648 (8 nov, Ana); el inicial no puede ser menor.',
    );
  });
});
