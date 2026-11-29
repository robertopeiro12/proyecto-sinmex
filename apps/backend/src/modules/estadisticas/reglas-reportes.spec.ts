import { BadRequestException } from '@nestjs/common';
import {
  aplicarTope,
  cobranzaPorDia,
  diasVencidos,
  fechaCorta,
  interpretarPersona,
  LineaVenta,
  listaIds,
  porcentaje,
  resumenCxc,
  textoLineas,
  ventasEnGeneral,
  ventasPorCliente,
  ventasPorProducto,
} from './reglas-reportes';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

function linea(p: Partial<LineaVenta>): LineaVenta {
  return {
    fecha: '2026-11-09',
    sucursalCodigo: 'TJ',
    ventaNotaId: 'n1',
    folio: 'TJ261109AP01',
    cliente: 'Cliente A',
    vendedor: 'Ana',
    presentacionId: 'p1',
    productoId: 'pr1',
    producto: 'Peñafiel',
    volumen: '355 ml',
    piezas: 1,
    montoCentavos: 1000,
    ...p,
  };
}

const nombres = { TJ: 'Tijuana', MX: 'Mexicali' };

describe('ventasEnGeneral', () => {
  const lineas = [
    linea({ piezas: 3, montoCentavos: 300 }),
    linea({ sucursalCodigo: 'MX', piezas: 2, montoCentavos: 200 }),
    linea({ fecha: '2026-11-10', piezas: 1, montoCentavos: 100 }),
  ];
  it('todas: TODAS (suma), luego una por sucursal por nombre', () => {
    const b = ventasEnGeneral(lineas, nombres, true);
    expect(b.map((x) => x.sucursal)).toEqual(['TODAS', 'Mexicali', 'Tijuana']);
    expect(b[0].renglones[0]).toEqual({
      fecha: '2026-11-09',
      volumen: '355 ml',
      piezas: 5,
      montoCentavos: 500,
    });
    expect(b[0].total).toEqual({ piezas: 6, montoCentavos: 600 });
    expect(b[2].total).toEqual({ piezas: 4, montoCentavos: 400 });
  });
  it('una sucursal: un solo bloque', () => {
    const b = ventasEnGeneral(
      lineas.filter((l) => l.sucursalCodigo === 'TJ'),
      nombres,
      false,
    );
    expect(b.map((x) => x.sucursal)).toEqual(['Tijuana']);
  });
  it('"1 L" y "1 Lt" caen en un renglón', () => {
    const b = ventasEnGeneral(
      [linea({ volumen: '1 L' }), linea({ volumen: '1 Lt' })],
      nombres,
      false,
    );
    expect(b[0].renglones).toHaveLength(1);
    expect(b[0].renglones[0].piezas).toBe(2);
  });
});

describe('ventasPorProducto', () => {
  const lineas = [
    linea({ piezas: 4 }),
    linea({
      fecha: '2026-11-10',
      productoId: 'pr2',
      producto: 'Jamaica',
      piezas: 2,
    }),
    linea({ sucursalCodigo: 'MX', piezas: 1 }),
  ];
  it('totalRango trae solo lo vendido de cada producto', () => {
    const r = ventasPorProducto(lineas, true);
    const pena = r.totalRango.find((x) => x.producto === 'Peñafiel')!;
    expect(pena.piezas).toBe(5);
    expect(pena.fecha).toBe('');
    expect(pena.sucursalCodigo).toBeNull();
    expect(r.dias).toHaveLength(3);
    expect(r.total.piezas).toBe(7);
  });
  it('sin todas, sucursal null en los días', () => {
    const r = ventasPorProducto(lineas.slice(0, 2), false);
    expect(r.dias.every((d) => d.sucursalCodigo === null)).toBe(true);
  });
});

describe('ventasPorCliente', () => {
  it('tamaños con ventas en orden, totales y Administración', () => {
    const r = ventasPorCliente([
      linea({
        ventaNotaId: 'a',
        volumen: '1 L',
        piezas: 2,
        montoCentavos: 200,
      }),
      linea({
        ventaNotaId: 'a',
        volumen: '355 ml',
        piezas: 1,
        montoCentavos: 100,
      }),
      linea({
        ventaNotaId: 'b',
        folio: 'X',
        vendedor: null,
        volumen: '355 ml',
        piezas: 3,
        montoCentavos: 300,
      }),
    ]);
    expect(r.tamanos).toEqual(['355 ml', '1 L']);
    const b = r.notas.find((n) => n.folio === 'X')!;
    expect(b.vendedor).toBe('Administración');
    expect('1 L' in b.piezasPorTamano).toBe(false);
    expect(r.total.piezasPorTamano).toEqual({ '355 ml': 4, '1 L': 2 });
    expect(r.total.montoCentavos).toBe(600);
  });
});

describe('cobranzaPorDia', () => {
  it('cuadra y el cheque suma a transferencia', () => {
    const r = cobranzaPorDia([
      {
        fecha: '2026-11-10',
        tipo: 'contado',
        conVendedor: true,
        metodo: 'efectivo',
        montoCentavos: 100,
      },
      {
        fecha: '2026-11-09',
        tipo: 'credito',
        conVendedor: false,
        metodo: 'cheque',
        montoCentavos: 50,
      },
      {
        fecha: '2026-11-09',
        tipo: 'credito',
        conVendedor: true,
        metodo: 'transferencia',
        montoCentavos: 25,
      },
    ]);
    expect(r.dias.map((d) => d.fecha)).toEqual(['2026-11-09', '2026-11-10']);
    expect(r.dias[0]).toEqual({
      fecha: '2026-11-09',
      totalCentavos: 75,
      contadoCentavos: 0,
      creditoCentavos: 75,
      vendedoresCentavos: 25,
      administracionCentavos: 50,
      efectivoCentavos: 0,
      transferenciaCentavos: 75,
    });
    expect(r.total.totalCentavos).toBe(175);
    expect(r.total.efectivoCentavos + r.total.transferenciaCentavos).toBe(175);
  });
});

describe('cuentas por cobrar', () => {
  it('diasVencidos', () => {
    expect(diasVencidos('2026-10-01', 14, '2026-11-17')).toBe(33);
    expect(diasVencidos('2026-10-01', null, '2026-11-17')).toBeNull();
  });
  it('resumenCxc', () => {
    const r = resumenCxc(
      [
        {
          sucursalCodigo: 'TJ',
          fecha: '2026-10-01',
          plazoDias: 14,
          saldoCentavos: 100,
        },
        {
          sucursalCodigo: 'TJ',
          fecha: '2026-11-16',
          plazoDias: 14,
          saldoCentavos: 50,
        },
        {
          sucursalCodigo: 'MX',
          fecha: '2026-10-01',
          plazoDias: null,
          saldoCentavos: 20,
        },
      ],
      '2026-11-17',
      nombres,
      true,
    );
    expect(r.filas.map((f) => f.sucursal)).toEqual(['Mexicali', 'Tijuana']);
    expect(r.filas[1]).toEqual({
      sucursal: 'Tijuana',
      totalCentavos: 150,
      sinVencerCentavos: 50,
      vencidoCentavos: 100,
    });
    expect(r.filas[0].sinVencerCentavos).toBe(20);
    expect(r.total).toEqual({
      sucursal: 'Total',
      totalCentavos: 170,
      sinVencerCentavos: 70,
      vencidoCentavos: 100,
    });
  });
});

describe('utilidades', () => {
  it('listaIds', () => {
    expect(listaIds(undefined)).toBeNull();
    expect(listaIds('')).toBeNull();
    expect(listaIds(`${U1},${U2}`)).toEqual([U1, U2]);
    expect(() => listaIds('x')).toThrow(BadRequestException);
  });
  it('interpretarPersona', () => {
    expect(interpretarPersona(undefined)).toBeNull();
    expect(interpretarPersona(`v:${U1}`)).toEqual({ tipo: 'vendedor', id: U1 });
    expect(interpretarPersona(`u:${U1}`)).toEqual({ tipo: 'usuario', id: U1 });
    expect(() => interpretarPersona('x')).toThrow(BadRequestException);
    expect(() => interpretarPersona('v:x')).toThrow(BadRequestException);
  });
  it('aplicarTope', () => {
    const filas = Array.from({ length: 5001 }, (_, i) => i);
    expect(aplicarTope(filas, false)).toEqual({ renglones: [], tope: 5000 });
    expect(aplicarTope([1, 2], false)).toEqual({
      renglones: [1, 2],
      tope: null,
    });
    expect(aplicarTope(filas, true).renglones).toHaveLength(5001);
    expect(aplicarTope(Array(50001).fill(0), true)).toEqual({
      renglones: [],
      tope: 50000,
    });
  });
  it('porcentaje y fechaCorta', () => {
    expect(porcentaje(5000, 12000)).toBe(42);
    expect(porcentaje(1, 0)).toBeNull();
    expect(fechaCorta('2026-11-09')).toBe('09-nov');
  });
  it('textoLineas', () => {
    expect(textoLineas([])).toBe('N/A');
    expect(
      textoLineas([
        { producto: 'Jamaica', volumen: '500 ml', piezas: 2 },
        { producto: 'Cebada', volumen: '1 L', piezas: 1 },
        { producto: 'Cebada', volumen: '500 ml', piezas: 2 },
      ]),
    ).toBe('Cebada 500 ml × 2, Cebada 1 L × 1, Jamaica 500 ml × 2');
  });
});
