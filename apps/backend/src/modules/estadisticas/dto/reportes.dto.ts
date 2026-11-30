import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Consulta de los reportes fijos por rango (Módulo de Información). El formato
 * se valida aquí; que el día exista, el orden y el tope de un año, `validarRango`.
 * Las listas (`presentaciones`, `productos`, `causas`) viajan como ids separados
 * por coma y las interpreta `listaIds`; ausente = todos. `persona` es
 * `v:<uuid>`, `u:<uuid>` o `n:<nombre>` (`interpretarPersona`).
 */
export class ConsultaReportesDto {
  @Matches(RE_FECHA, {
    message: 'La fecha "desde" debe tener el formato AAAA-MM-DD.',
  })
  desde!: string;

  @Matches(RE_FECHA, {
    message: 'La fecha "hasta" debe tener el formato AAAA-MM-DD.',
  })
  hasta!: string;

  /** Código de sucursal o `todas`: lo interpreta `resolverAlcance`. */
  @IsOptional()
  @IsString()
  sucursal?: string;

  /** Id de vendedor o `administracion`. */
  @IsOptional()
  @IsString()
  vendedor?: string;

  @IsOptional()
  @IsString()
  persona?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'El cliente no es válido.' })
  cliente?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'El vehículo no es válido.' })
  vehiculo?: string;

  @IsOptional()
  @IsString()
  presentaciones?: string;

  @IsOptional()
  @IsString()
  productos?: string;

  @IsOptional()
  @IsString()
  causas?: string;

  @IsOptional()
  @IsIn(['1'])
  excel?: string;

  @IsOptional()
  @IsIn(['1'])
  recibida?: string;

  @IsOptional()
  @IsIn(['cliente', 'prospecto'])
  tipoCliente?: string;

  @IsOptional()
  @IsIn(['resumido', 'detallado'])
  vista?: string;
}

/** Cuentas por Cobrar al cierre de un día. */
export class ConsultaCorteDto {
  @Matches(RE_FECHA, {
    message: 'La fecha debe tener el formato AAAA-MM-DD.',
  })
  fecha!: string;

  @IsOptional()
  @IsString()
  sucursal?: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'El cliente no es válido.' })
  cliente?: string;

  @IsOptional()
  @IsIn(['1'])
  vencidas?: string;

  @IsOptional()
  @IsIn(['1'])
  excel?: string;
}

/** Listas para llenar los filtros del portal. */
export class OpcionesReportesDto {
  @IsOptional()
  @IsString()
  sucursal?: string;
}
