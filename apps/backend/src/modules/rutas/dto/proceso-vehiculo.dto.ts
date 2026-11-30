import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { MENSAJE_KM } from '../reglas-procesos-vehiculos';

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MENSAJE_FORMATO_FECHA = 'La fecha debe tener el formato AAAA-MM-DD.';
const MENSAJE_VEHICULO = 'Elige el vehículo.';

/** La lista del dia. */
export class ConsultaProcesosVehiculoDto {
  @Matches(RE_FECHA, { message: MENSAJE_FORMATO_FECHA })
  fecha!: string;

  /** Codigo de sucursal o `todas`: lo interpreta `resolverAlcance`. */
  @IsOptional()
  @IsString({ message: 'La sucursal no es válida.' })
  sucursal?: string;
}

/** `GET /procesos/kilometraje/ultimo`. */
export class ConsultaUltimoKmDto {
  @IsUUID(undefined, { message: MENSAJE_VEHICULO })
  vehiculo!: string;

  @Matches(RE_FECHA, { message: MENSAJE_FORMATO_FECHA })
  fecha!: string;

  /** El registro que se corrige: no cuenta contra si mismo. */
  @IsOptional()
  @IsUUID(undefined, { message: 'El registro no es válido.' })
  excluir?: string;
}

/** Lo comun; vendedor o nombre (uno) lo revisan las reglas. */
class DatosVehiculoDto {
  @Matches(RE_FECHA, { message: MENSAJE_FORMATO_FECHA })
  fecha!: string;

  @IsUUID(undefined, { message: MENSAJE_VEHICULO })
  vehiculoId!: string;

  @IsOptional()
  @IsUUID(undefined, { message: 'El vendedor no es válido.' })
  vendedorId?: string | null;

  @IsOptional()
  @IsString({ message: 'El nombre no es válido.' })
  nombre?: string | null;
}

export class EditarKilometrajeDto extends DatosVehiculoDto {
  @IsNumber({}, { message: MENSAJE_KM })
  kmInicial!: number;

  @IsNumber({}, { message: MENSAJE_KM })
  kmFinal!: number;
}

export class CrearKilometrajeDto extends EditarKilometrajeDto {
  @IsString({ message: 'Elige la sucursal.' })
  sucursal!: string;
}

export class EditarMantenimientoDto extends DatosVehiculoDto {
  @IsString({ message: 'Escribe el comentario.' })
  comentario!: string;
}

export class CrearMantenimientoDto extends EditarMantenimientoDto {
  @IsString({ message: 'Elige la sucursal.' })
  sucursal!: string;
}
