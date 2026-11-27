import { IsString, Length } from 'class-validator';
import { Trim } from '../../common/transforms';

export class LoginDto {
  /** Correo electrónico o DNI. */
  @Trim()
  @IsString()
  @Length(3, 150, { message: 'Ingresa tu correo o DNI' })
  identifier: string;

  @IsString()
  @Length(1, 72, { message: 'Ingresa tu contraseña' })
  password: string;
}
