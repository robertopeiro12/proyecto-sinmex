import { compararTamano } from '../produccion/reglas-corte';
import { diasVencidos, llaveTamano } from './reglas-reportes';

/**
 * Análisis de Cliente (Información), sin base. Spec:
 * docs/superpowers/specs/2026-11-30-analisis-cliente-design.md (D2–D5).
 * Tipos duplicados en apps/portal/src/lib/analisis-cliente.ts: si cambias uno,
 * cambia el otro.
 */

/** Piezas de un producto y tamaño, por origen. Dinero en centavos. */
export interface LineaAnalisis {
  productoId: string;
  producto: string;
  volumen: string;
  piezas: number;
  importeCentavos: number;
  merma: number;
  promocion: number;
  importePromocionCentavos: number;
  /** Piezas regaladas que ese día no tenían precio para el cliente. */
  promocionSinPrecio: number;
}

export interface Cantidades {
  piezas: number;
  importeCentavos: number;
  merma: number;
  promocion: number;
  importePromocionCentavos: number;
}

export interface ProductoAnalisis extends Cantidades {
  productoId: string;
  producto: string;
}

export interface TamanoAnalisis extends Cantidades {
  volumen: string;
  /** Merma ÷ ventas del tamaño, en %, un decimal; `null` sin ventas. */
  porcentajeMerma: number | null;
  /** Piezas del tamaño ÷ días que compró, un decimal; `null` sin compras. */
  promedioPiezas: number | null;
  productos: ProductoAnalisis[];
}

export interface DeudaAnalisis {
  montoCentavos: number;
  notas: number;
}

export interface AnalisisCliente {
  cliente: {
    id: string;
    nombre: string;
    sucursalCodigo: string;
    diasCredito: number | null;
  };
  desde: string;
  hasta: string;
  total: Cantidades;
  promocionSinPrecio: number;
  visitas: number;
  compras: number;
  /** Compras ÷ visitas, en %, entero; `null` sin visitas. */
  eficiencia: number | null;
  /** Importe ÷ días que compró; `null` sin compras. */
  promedioImporteCentavos: number | null;
  deuda: {
    total: DeudaAnalisis;
    sinVencer: DeudaAnalisis;
    vencida: DeudaAnalisis;
  };
  tamanos: TamanoAnalisis[];
}

const unDecimal = (n: number): number => Math.round(n * 10) / 10;

/**
 * Visitas = días en ruta más días que compró sin estar en ruta (el cliente,
 * 2026-11-30: la venta del portal cuenta la visita y la venta). Compras = días
 * distintos en que compró. Así nunca pasa de 100%.
 */
export function eficiencia(
  diasEnRuta: readonly string[],
  diasDeCompra: readonly string[],
): { visitas: number; compras: number; eficiencia: number | null } {
  const compras = new Set(diasDeCompra).size;
  const visitas = new Set([...diasEnRuta, ...diasDeCompra]).size;
  return {
    visitas,
    compras,
    eficiencia: visitas === 0 ? null : Math.round((compras / visitas) * 100),
  };
}

const CEROS: Cantidades = {
  piezas: 0,
  importeCentavos: 0,
  merma: 0,
  promocion: 0,
  importePromocionCentavos: 0,
};

const sumar = (a: Cantidades, b: Cantidades): Cantidades => ({
  piezas: a.piezas + b.piezas,
  importeCentavos: a.importeCentavos + b.importeCentavos,
  merma: a.merma + b.merma,
  promocion: a.promocion + b.promocion,
  importePromocionCentavos:
    a.importePromocionCentavos + b.importePromocionCentavos,
});

/** Un bloque por tamaño ("1 L" y "1 Lt" son uno) con un renglón por producto. */
export function porTamano(
  lineas: readonly LineaAnalisis[],
  compras: number,
): TamanoAnalisis[] {
  const bloques = new Map<
    string,
    { volumen: string; productos: Map<string, ProductoAnalisis> }
  >();
  for (const l of lineas) {
    const clave = llaveTamano(l.volumen);
    const b = bloques.get(clave) ?? {
      volumen: l.volumen,
      productos: new Map<string, ProductoAnalisis>(),
    };
    bloques.set(clave, b);
    const p = b.productos.get(l.productoId) ?? {
      ...CEROS,
      productoId: l.productoId,
      producto: l.producto,
    };
    b.productos.set(l.productoId, { ...p, ...sumar(p, l) });
  }
  return [...bloques.values()]
    .sort((a, b) => compararTamano(a.volumen, b.volumen))
    .map(({ volumen, productos }) => {
      const t = [...productos.values()].reduce(sumar, CEROS);
      return {
        volumen,
        ...t,
        porcentajeMerma:
          t.piezas === 0 ? null : unDecimal((t.merma / t.piezas) * 100),
        promedioPiezas: compras === 0 ? null : unDecimal(t.piezas / compras),
        productos: [...productos.values()].sort((a, b) =>
          a.producto.localeCompare(b.producto, 'es'),
        ),
      };
    });
}

/** La deuda al corte, con la regla de Cuentas por Cobrar. */
export function deudaAlCorte(
  notas: readonly {
    fecha: string;
    plazoDias: number | null;
    saldoCentavos: number;
  }[],
  corte: string,
): AnalisisCliente['deuda'] {
  const suma = (xs: typeof notas): DeudaAnalisis => ({
    montoCentavos: xs.reduce((s, n) => s + n.saldoCentavos, 0),
    notas: xs.length,
  });
  const vencida = (n: (typeof notas)[number]) =>
    (diasVencidos(n.fecha, n.plazoDias, corte) ?? 0) > 0;
  return {
    total: suma(notas),
    sinVencer: suma(notas.filter((n) => !vencida(n))),
    vencida: suma(notas.filter(vencida)),
  };
}

export function armarAnalisis(e: {
  cliente: AnalisisCliente['cliente'];
  desde: string;
  hasta: string;
  lineas: readonly LineaAnalisis[];
  diasEnRuta: readonly string[];
  diasDeCompra: readonly string[];
  notas: Parameters<typeof deudaAlCorte>[0];
}): AnalisisCliente {
  const ef = eficiencia(e.diasEnRuta, e.diasDeCompra);
  const total = e.lineas.reduce<Cantidades>(sumar, CEROS);
  return {
    cliente: e.cliente,
    desde: e.desde,
    hasta: e.hasta,
    total,
    promocionSinPrecio: e.lineas.reduce((s, l) => s + l.promocionSinPrecio, 0),
    ...ef,
    promedioImporteCentavos:
      ef.compras === 0 ? null : Math.round(total.importeCentavos / ef.compras),
    deuda: deudaAlCorte(e.notas, e.hasta),
    tamanos: porTamano(e.lineas, ef.compras),
  };
}
