import type { LineaVenta } from './reglas-reportes';
import type { LineaMerma } from './reglas-reportes-operacion';
import type { ReportesVehiculosRepository } from './reportes-vehiculos.repository';
import type { ReportesOperacionRepository } from './reportes-operacion.repository';
import type { ReportesRepository } from './reportes.repository';
import { ReportesService } from './reportes.service';

/** El servicio con repositorios falsos: solo lo que no se ve en las reglas puras. */
function servicio(
  repo: Partial<Record<keyof ReportesRepository, jest.Mock>>,
  operacion: Partial<Record<keyof ReportesOperacionRepository, jest.Mock>> = {},
) {
  const base = {
    // Usuario General (sin sucursal): con `sucursal=todas` ve todas.
    buscarSucursalUsuario: jest
      .fn()
      .mockResolvedValue({ id: null, codigo: null }),
    nombresSucursales: jest.fn().mockResolvedValue({ TJ: 'Tijuana' }),
  };
  return new ReportesService(
    { ...base, ...repo } as unknown as ReportesRepository,
    operacion as unknown as ReportesOperacionRepository,
    {} as unknown as ReportesVehiculosRepository,
  );
}

function linea(fecha: string, volumen: string): LineaVenta {
  return {
    fecha,
    sucursalCodigo: 'TJ',
    ventaNotaId: `${fecha}|${volumen}`,
    folio: 'TJ000000AP01',
    cliente: 'Cliente',
    vendedor: null,
    presentacionId: volumen,
    productoId: 'p',
    producto: 'Horchata',
    volumen,
    piezas: 1,
    montoCentavos: 650,
  };
}

/** `dias` días desde el 2019-01-01. */
function fechas(dias: number): string[] {
  return Array.from({ length: dias }, (_, i) =>
    new Date(Date.UTC(2019, 0, 1 + i)).toISOString().slice(0, 10),
  );
}

describe('ReportesService', () => {
  it('Ventas en General con Todas: el tope cuenta cada renglón una vez (no el bloque TODAS otra vez)', async () => {
    // 260 días × 10 tamaños = 2,600 renglones de TJ. Con el bloque TODAS
    // contado aparte serían 5,200 (> 5,000) aunque solo hay 2,600.
    const dias = fechas(260);
    const lineas = dias.flatMap((f) =>
      Array.from({ length: 10 }, (_, k) => linea(f, `${(k + 1) * 100} ml`)),
    );
    const s = servicio({
      lineasVentas: jest.fn().mockResolvedValue(lineas),
      sumasVentas: jest.fn().mockResolvedValue(lineas),
    });
    const r = await s.ventasGeneral('u', {
      desde: dias[0],
      hasta: dias[dias.length - 1],
      sucursal: 'todas',
    });
    expect(r.tope).toBeNull();
    expect(r.bloques.map((b) => b.renglones.length)).toEqual([2600, 2600]);
  });

  it('Merma: si la lectura llega al límite, avisa el tope en vez de agrupar a medias', async () => {
    const l: LineaMerma = {
      id: 'm1',
      origen: 'registro',
      fecha: '2019-01-01',
      sucursalCodigo: 'TJ',
      cliente: 'Almacén',
      usuario: 'Ana',
      causa: 'Rota',
      lado: 'recibida',
      producto: 'Horchata',
      volumen: '1 L',
      piezas: 1,
    };
    // 200,001 líneas = una más de las que se leen: hay más en la base.
    const lineas = Array.from({ length: 200_001 }, () => l);
    const s = servicio({}, { merma: jest.fn().mockResolvedValue(lineas) });
    const r = await s.merma('u', {
      desde: '2019-01-01',
      hasta: '2019-01-31',
      sucursal: 'todas',
    });
    expect(r.tope).not.toBeNull();
    expect(r.renglones).toEqual([]);
  });
});
