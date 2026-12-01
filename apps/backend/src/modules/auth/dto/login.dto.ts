import { IsString, MaxLength, MinLength } from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(1, { message: 'El login es obligatorio.' })
  @MaxLength(200, { message: 'El login es demasiado largo.' })
  login!: string;

  @IsString()
  @MinLength(1, { message: 'La contrasena es obligatoria.' })
  @MaxLength(200, { message: 'La contrasena es demasiado larga.' })
  password!: string;
}
