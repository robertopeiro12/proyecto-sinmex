/**
 * Reportes de Vehículos (pieza 2, PR B), sin base: Kilometraje resumido.
 * Spec: docs/superpowers/specs/2026-11-30-procesos-vehiculos-design.md (D4, D5).
 * Kilómetros en DÉCIMAS de km enteras. Copia de tipos en
 * apps/portal/src/lib/reportes-informacion.ts: si cambias uno, cambia el otro.
 */

/** Un registro de kilometraje (app o portal); renglón del Detallado. */
export interface RenglonKmDetallado {
  fecha: string;
  sucursalCodigo: string;
  /** Vendedor, o el nombre escrito en Procesos. */
  usuario: string;
  vehiculo: string;
  kmInicialDecimas: number;
  kmFinalDecimas: number;
  recorridosDecimas: number;
}

/** Lo que trae el SQL; `usuario` no hace falta para el resumen. */
export interface FilaKm extends Omit<RenglonKmDetallado, 'recorridosDecimas'> {
  vehiculoId: string;
}

export interface RenglonKmResumido {
  sucursalCodigo: string;
  vehiculo: string;
  kmInicialDecimas: number;
  kmFinalDecimas: number;
  recorridosDecimas: number;
  /** Entero, en km. */
  promedioDiario: number;
}

export interface RenglonMantenimiento {
  fecha: string;
  sucursalCodigo: string;
  usuario: string;
  vehiculo: string;
  comentario: string;
}

/** Del 9 al 15 son 6 (el ejemplo del cliente); el mismo día, 0. */
export function diasTranscurridos(desde: string, hasta: string): number {
  return Math.round(
    (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * Un renglón por vehículo con registros en el rango. Km inicial: el del primer
 * registro si es de `desde`; si no, el último km final anterior (`anteriores`,
 * por vehículo); si no hay, el del primer registro. Km final: el del último.
 * Dentro de un día manda el odómetro, no el orden de captura.
 */
export function resumenKilometraje(
  filas: readonly FilaKm[],
  anteriores: ReadonlyMap<string, number>,
  desde: string,
  hasta: string,
): RenglonKmResumido[] {
  const porVehiculo = new Map<string, FilaKm[]>();
  for (const f of filas)
    porVehiculo.set(f.vehiculoId, [
      ...(porVehiculo.get(f.vehiculoId) ?? []),
      f,
    ]);
  const dias = Math.max(1, diasTranscurridos(desde, hasta));
  return [...porVehiculo.entries()]
    .map(([id, registros]) => {
      const orden = [...registros].sort(
        (a, b) =>
          a.fecha.localeCompare(b.fecha) ||
          a.kmInicialDecimas - b.kmInicialDecimas ||
          a.kmFinalDecimas - b.kmFinalDecimas,
      );
      const primero = orden[0];
      const ultimo = orden[orden.length - 1];
      const inicial =
        primero.fecha === desde
          ? primero.kmInicialDecimas
          : (anteriores.get(id) ?? primero.kmInicialDecimas);
      const recorridos = ultimo.kmFinalDecimas - inicial;
      return {
        sucursalCodigo: primero.sucursalCodigo,
        vehiculo: primero.vehiculo,
        kmInicialDecimas: inicial,
        kmFinalDecimas: ultimo.kmFinalDecimas,
        recorridosDecimas: recorridos,
        promedioDiario: Math.round(recorridos / 10 / dias),
      };
    })
    .sort(
      (a, b) =>
        a.sucursalCodigo.localeCompare(b.sucursalCodigo) ||
        a.vehiculo.localeCompare(b.vehiculo, 'es'),
    );
}
