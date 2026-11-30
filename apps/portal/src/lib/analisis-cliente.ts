import { apiFetch } from "./api";

// Copia de los tipos de apps/backend/src/modules/estadisticas/reglas-analisis-cliente.ts (el portal
// no puede importar del backend): un cambio de forma en un lado exige el equivalente en el otro.

export interface Cantidades {
  piezas: number;
  importeCentavos: number;
  /** Solo la recibida de ese cliente. */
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
  /** Merma ÷ ventas del tamaño, en %, un decimal; null sin ventas. */
  porcentajeMerma: number | null;
  /** Piezas del tamaño ÷ días que compró; null sin compras. */
  promedioPiezas: number | null;
  productos: ProductoAnalisis[];
}

export interface DeudaAnalisis {
  montoCentavos: number;
  notas: number;
}

export interface AnalisisCliente {
  cliente: { id: string; nombre: string; sucursalCodigo: string; diasCredito: number | null };
  desde: string;
  hasta: string;
  total: Cantidades;
  /** Piezas regaladas que ese día no tenían precio para el cliente. */
  promocionSinPrecio: number;
  /** Días en ruta más días que compró sin estar en ruta. */
  visitas: number;
  compras: number;
  /** Compras ÷ visitas, en %; null sin visitas. */
  eficiencia: number | null;
  promedioImporteCentavos: number | null;
  /** A la fecha final. */
  deuda: { total: DeudaAnalisis; sinVencer: DeudaAnalisis; vencida: DeudaAnalisis };
  tamanos: TamanoAnalisis[];
}

export function leerAnalisisCliente(cliente: string, desde: string, hasta: string): Promise<AnalisisCliente> {
  return apiFetch<AnalisisCliente>(`/analisis-cliente?${new URLSearchParams({ cliente, desde, hasta }).toString()}`);
}
