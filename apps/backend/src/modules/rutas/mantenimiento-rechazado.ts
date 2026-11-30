/**
 * Un comentario de mantenimiento que el DOMINIO no acepta. Como `GastoRechazado`:
 * no importa nada del contrato; `push` la traduce a su codigo
 * (`sincronizacion/despacho-mantenimiento-vehiculo.ts`).
 */
export type RazonRechazoMantenimiento =
  /** El vehiculo no es de la sucursal del vendedor o esta dado de baja (uno desactivado si entra). */
  | 'vehiculo-inexistente'
  /** El id (la clave) ya lo ocupa otro registro. */
  | 'mantenimiento-id-ocupado';

export interface RechazoMantenimiento {
  razon: RazonRechazoMantenimiento;
  /** En el espanol que leera quien tenga la tablet en la mano. */
  motivo: string;
}

export class MantenimientoRechazado extends Error {
  readonly razon: RazonRechazoMantenimiento;

  constructor({ razon, motivo }: RechazoMantenimiento) {
    super(motivo);
    this.name = 'MantenimientoRechazado';
    this.razon = razon;
  }
}
