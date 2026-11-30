import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsString,
} from 'class-validator';

/** `PUT /perfiles/:id/permisos`: prende o apaga varias claves a la vez. */
export class AsignarPermisosPerfilDto {
  @IsArray({ message: 'Los permisos deben ser una lista.' })
  @ArrayNotEmpty({ message: 'Elige al menos un permiso.' })
  @ArrayMaxSize(100, { message: 'Son demasiados permisos.' })
  @IsString({ each: true, message: 'Uno de los permisos no es válido.' })
  claves!: string[];

  @IsBoolean({ message: 'Indica si se prende o se apaga.' })
  habilitado!: boolean;
}
