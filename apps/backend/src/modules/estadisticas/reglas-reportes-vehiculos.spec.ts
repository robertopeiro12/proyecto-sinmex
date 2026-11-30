import {
  diasTranscurridos,
  resumenKilometraje,
  type FilaKm,
} from './reglas-reportes-vehiculos';

const fila = (
  fecha: string,
  ini: number,
  fin: number,
  extra: Partial<FilaKm> = {},
): FilaKm => ({
  vehiculoId: 'a',
  vehiculo: 'Nissan',
  sucursalCodigo: 'TJ',
  usuario: 'Ana',
  fecha,
  kmInicialDecimas: ini * 10,
  kmFinalDecimas: fin * 10,
  ...extra,
});
const D = '2026-11-09';
const H = '2026-11-15';

describe('diasTranscurridos', () => {
  it('como el ejemplo del cliente', () => {
    expect(diasTranscurridos(D, H)).toBe(6);
    expect(diasTranscurridos(D, D)).toBe(0);
  });
});

describe('resumenKilometraje', () => {
  it('el ejemplo del cliente: 120 km en 6 días = 20', () => {
    expect(
      resumenKilometraje(
        [fila('2026-11-15', 101600, 101648), fila(D, 101528, 101600)],
        new Map([['a', 5]]),
        D,
        H,
      ),
    ).toEqual([
      {
        sucursalCodigo: 'TJ',
        vehiculo: 'Nissan',
        kmInicialDecimas: 1015280,
        kmFinalDecimas: 1016480,
        recorridosDecimas: 1200,
        promedioDiario: 20,
      },
    ]);
  });
  it('sin registro en la fecha inicial toma el último km final anterior', () => {
    const [r] = resumenKilometraje(
      [fila('2026-11-12', 130, 150)],
      new Map([['a', 1000]]),
      D,
      H,
    );
    expect(r.kmInicialDecimas).toBe(1000);
    expect(r.recorridosDecimas).toBe(500);
    expect(r.promedioDiario).toBe(8);
  });
  it('sin anterior, el del primer registro', () => {
    const [r] = resumenKilometraje(
      [fila('2026-11-12', 130, 150)],
      new Map(),
      D,
      H,
    );
    expect(r.kmInicialDecimas).toBe(1300);
  });
  it('un solo día se divide entre 1', () => {
    const [r] = resumenKilometraje([fila(D, 100, 185)], new Map(), D, D);
    expect(r.promedioDiario).toBe(85);
  });
  it('dos registros el mismo día capturados al revés', () => {
    const [r] = resumenKilometraje(
      [fila(D, 120, 140), fila(D, 100, 120)],
      new Map(),
      D,
      D,
    );
    expect(r).toMatchObject({ kmInicialDecimas: 1000, kmFinalDecimas: 1400 });
  });
  it('ordena por sucursal y vehículo', () => {
    const r = resumenKilometraje(
      [
        fila(D, 1, 2, { vehiculoId: 'b', vehiculo: 'Zeta' }),
        fila(D, 1, 2),
        fila(D, 1, 2, { vehiculoId: 'c', sucursalCodigo: 'MX' }),
      ],
      new Map(),
      D,
      H,
    );
    expect(r.map((x) => `${x.sucursalCodigo} ${x.vehiculo}`)).toEqual([
      'MX Nissan',
      'TJ Nissan',
      'TJ Zeta',
    ]);
  });
});
