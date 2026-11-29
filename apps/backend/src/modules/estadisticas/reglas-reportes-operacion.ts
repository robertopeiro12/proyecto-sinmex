import { compararTamano } from '../produccion/reglas-corte';
import { llaveTamano, textoLineas } from './reglas-reportes';

/**
 * Reglas puras de los reportes de producto (Merma, Retiro, Promociones,
 * Consumo, Producción/Compras). Los tipos se duplican en el portal
 * (`apps/portal/src/lib/reportes-informacion.ts`): si cambias uno, cambia el
 * otro.
 */

export type OrigenMerma = 'app' | 'procesos' | 'registro';

/** Una línea de un registro de merma tal como sale de la base. */
export interface LineaMerma {
  id: string;
  origen: OrigenMerma;
  fecha: string;
  sucursalCodigo: string;
  cliente: string;
  usuario: string;
  causa: string;
  lado: 'recibida' | 'cambiada';
  producto: string;
  volumen: string;
  piezas: number;
}

export interface RenglonMerma {
  id: string;
  origen: OrigenMerma;
  fecha: string;
  sucursalCodigo: string;
  cliente: string;
  usuario: string;
  recibida: string;
  cambiada: string;
  cantidad: number;
  causa: string;
}

export interface RenglonProspecto {
  fecha: string;
  sucursalCodigo: string;
  /** Vendedor de la app, o '—' si lo capturó el portal. */
  usuario: string;
  nombre: string;
  /** Se dio de baja después: es historia y sale, marcado. */
  dadoDeBaja: boolean;
  encargado: string | null;
  telefono: string;
  comentario: string | null;
}

export interface RenglonCliente {
  fecha: string;
  sucursalCodigo: string;
  usuario: string | null;
  cliente: string;
  /** Se dio de baja después: es historia y sale, marcado. */
  dadoDeBaja: boolean;
  encargado: string | null;
  telefono: string;
  factura: boolean;
  diasCredito: number | null;
  domicilio: string | null;
  /** Solo cuando no hay domicilio y sí coordenada. */
  mapa: string | null;
  comentario: string | null;
}

/** Una nota en cuenta perdida (reporte Cuentas Perdidas). */
export interface RenglonCuentaPerdida {
  /** Fecha de la VENTA: el sistema no guarda el día en que se marcó perdida. */
  fecha: string;
  sucursalCodigo: string;
  folio: string;
  cliente: string;
  /** 'Administración' cuando la nota no tiene vendedor. */
  vendedor: string;
  montoCentavos: number;
  /** Monto de la nota menos sus abonos vivos; nunca negativo. */
  perdidoCentavos: number;
}

export interface TotalCuentasPerdidas {
  notas: number;
  montoCentavos: number;
  perdidoCentavos: number;
}

export function totalCuentasPerdidas(
  filas: RenglonCuentaPerdida[],
): TotalCuentasPerdidas {
  return {
    notas: filas.length,
    montoCentavos: filas.reduce((s, f) => s + f.montoCentavos, 0),
    perdidoCentavos: filas.reduce((s, f) => s + f.perdidoCentavos, 0),
  };
}

export interface RenglonRetiro {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  producto: string;
  cantidad: number;
}

export interface RenglonPromocion {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  cliente: string;
  esProspecto: boolean;
  producto: string;
  presentacion: string;
  cantidad: number;
}

export interface RenglonConsumoDetallado {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  producto: string;
  presentacion: string;
  cantidad: number;
}

export interface RenglonConsumoResumido {
  fecha: string;
  sucursalCodigo: string;
  volumen: string;
  cantidad: number;
}

export type RenglonProduccionCompras = RenglonConsumoDetallado;

/** Un renglón por registro: las líneas recibidas y cambiadas pasan a texto. */
export function mermaPorRegistro(lineas: LineaMerma[]): RenglonMerma[] {
  const mapa = new Map<
    string,
    { r: RenglonMerma; rec: LineaMerma[]; cam: LineaMerma[] }
  >();
  for (const l of lineas) {
    let g = mapa.get(l.id);
    if (!g) {
      g = {
        r: {
          id: l.id,
          origen: l.origen,
          fecha: l.fecha,
          sucursalCodigo: l.sucursalCodigo,
          cliente: l.cliente,
          usuario: l.usuario,
          recibida: '',
          cambiada: '',
          cantidad: 0,
          causa: l.causa,
        },
        rec: [],
        cam: [],
      };
      mapa.set(l.id, g);
    }
    (l.lado === 'recibida' ? g.rec : g.cam).push(l);
  }
  const texto = (ls: LineaMerma[]) => textoLineas(ls);
  return [...mapa.values()]
    .map(({ r, rec, cam }) => ({
      ...r,
      recibida: texto(rec),
      cambiada: texto(cam),
      cantidad: rec.reduce((s, l) => s + l.piezas, 0),
    }))
    .sort(
      (a, b) =>
        a.fecha.localeCompare(b.fecha) ||
        a.sucursalCodigo.localeCompare(b.sucursalCodigo) ||
        a.usuario.localeCompare(b.usuario, 'es') ||
        a.cliente.localeCompare(b.cliente, 'es') ||
        a.id.localeCompare(b.id),
    );
}

/** Suma por (día, sucursal, tamaño); "1 L" y "1 Lt" son el mismo tamaño. */
export function consumoResumido(
  lineas: {
    fecha: string;
    sucursalCodigo: string;
    volumen: string;
    piezas: number;
  }[],
): RenglonConsumoResumido[] {
  const mapa = new Map<string, RenglonConsumoResumido>();
  for (const l of lineas) {
    const k = `${l.fecha}|${l.sucursalCodigo}|${llaveTamano(l.volumen)}`;
    let r = mapa.get(k);
    if (!r) {
      r = {
        fecha: l.fecha,
        sucursalCodigo: l.sucursalCodigo,
        volumen: l.volumen,
        cantidad: 0,
      };
      mapa.set(k, r);
    }
    r.cantidad += l.piezas;
  }
  return [...mapa.values()].sort(
    (a, b) =>
      a.fecha.localeCompare(b.fecha) ||
      a.sucursalCodigo.localeCompare(b.sucursalCodigo) ||
      compararTamano(a.volumen, b.volumen),
  );
}
