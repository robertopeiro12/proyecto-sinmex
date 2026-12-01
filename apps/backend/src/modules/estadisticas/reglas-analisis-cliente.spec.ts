import {
  armarAnalisis,
  deudaAlCorte,
  eficiencia,
  porTamano,
  type LineaAnalisis,
} from './reglas-analisis-cliente';

const linea = (e: Partial<LineaAnalisis>): LineaAnalisis => ({
  productoId: 'h',
  producto: 'Horchata',
  volumen: '355 ml',
  piezas: 0,
  importeCentavos: 0,
  merma: 0,
  promocion: 0,
  importePromocionCentavos: 0,
  promocionSinPrecio: 0,
  ...e,
});

describe('eficiencia', () => {
  it('el ejemplo del cliente: 4 lunes en ruta, compró 3 y un jueves por el portal = 80%', () => {
    expect(
      eficiencia(['02', '09', '16', '23'], ['02', '12', '16', '23']),
    ).toEqual({ visitas: 5, compras: 4, eficiencia: 80 });
  });
  it('dos notas el mismo día son una compra; dos vendedores en ruta, una visita', () => {
    expect(eficiencia(['02', '02'], ['02', '02'])).toEqual({
      visitas: 1,
      compras: 1,
      eficiencia: 100,
    });
  });
  it('sin visitas, null', () => {
    expect(eficiencia([], []).eficiencia).toBeNull();
  });
});

describe('porTamano', () => {
  it('% merma y promedio por tamaño, sin importar el sabor', () => {
    const [t] = porTamano(
      [
        linea({ piezas: 300, importeCentavos: 300000, merma: 4 }),
        linea({
          productoId: 'j',
          producto: 'Jamaica',
          piezas: 200,
          merma: 6,
          promocion: 2,
        }),
      ],
      4,
    );
    expect(t).toMatchObject({
      volumen: '355 ml',
      piezas: 500,
      merma: 10,
      porcentajeMerma: 2,
      promedioPiezas: 125,
      promocion: 2,
    });
    expect(t.productos.map((p) => p.producto)).toEqual(['Horchata', 'Jamaica']);
  });
  it('junta "1 L" con "1 Lt" y ordena por mililitros', () => {
    const r = porTamano(
      [
        linea({ volumen: '1 L', piezas: 1 }),
        linea({ volumen: '500 ml', piezas: 2 }),
        linea({ volumen: '1 Lt', merma: 3 }),
      ],
      1,
    );
    expect(r.map((t) => [t.volumen, t.piezas, t.merma])).toEqual([
      ['500 ml', 2, 0],
      ['1 L', 1, 3],
    ]);
    expect(r[1].productos).toHaveLength(1);
  });
  it('solo merma: sin porcentaje; sin compras: sin promedio', () => {
    expect(porTamano([linea({ merma: 2 })], 0)[0]).toMatchObject({
      porcentajeMerma: null,
      promedioPiezas: null,
    });
  });
});

describe('deudaAlCorte', () => {
  it('vencida solo si pasó el plazo; sin plazo no vence', () => {
    const n = (
      fecha: string,
      plazoDias: number | null,
      saldoCentavos: number,
    ) => ({ fecha, plazoDias, saldoCentavos });
    expect(
      deudaAlCorte(
        [
          n('2026-11-23', 7, 100),
          n('2026-11-22', 7, 200),
          n('2026-01-01', null, 400),
        ],
        '2026-11-30',
      ),
    ).toEqual({
      total: { montoCentavos: 700, notas: 3 },
      sinVencer: { montoCentavos: 500, notas: 2 },
      vencida: { montoCentavos: 200, notas: 1 },
    });
  });
});

describe('armarAnalisis', () => {
  const base = {
    cliente: { id: 'c', nombre: 'Tacos', sucursalCodigo: 'TJ', diasCredito: 7 },
    desde: '2026-11-01',
    hasta: '2026-11-30',
    diasEnRuta: [],
    notas: [],
  };
  it('promedio de importe entre los días que compró y total', () => {
    const a = armarAnalisis({
      ...base,
      lineas: [
        linea({
          piezas: 10,
          importeCentavos: 550000,
          promocion: 3,
          promocionSinPrecio: 1,
        }),
      ],
      diasDeCompra: ['1', '2', '3', '4'],
    });
    expect(a.promedioImporteCentavos).toBe(137500);
    expect(a.total).toMatchObject({ piezas: 10, promocion: 3 });
    expect(a.promocionSinPrecio).toBe(1);
  });
  it('sin nada', () => {
    const a = armarAnalisis({ ...base, lineas: [], diasDeCompra: [] });
    expect(a).toMatchObject({
      eficiencia: null,
      promedioImporteCentavos: null,
      tamanos: [],
      total: { piezas: 0 },
    });
  });
});
