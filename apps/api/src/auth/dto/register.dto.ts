import {
  Equals,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from 'class-validator';
import { DNI_REGEX, PASSWORD_REGEX, PHONE_REGEX, SUPPLY_NUMBER_REGEX } from '@aquagest/shared';
import { NormalizeEmail, Trim } from '../../common/transforms';

/**
 * Registro de ciudadanos. Solo se piden los datos mínimos necesarios
 * (Ley N.º 29733) y el consentimiento expreso es obligatorio.
 */
export class RegisterDto {
  /** DNI de 8 dígitos. */
  @Trim()
  @Matches(DNI_REGEX, { message: 'El DNI debe tener 8 dígitos' })
  dni: string;

  @Trim()
  @IsString()
  @Length(2, 100, { message: 'Los nombres deben tener entre 2 y 100 caracteres' })
  firstName: string;

  @Trim()
  @IsString()
  @Length(2, 100, { message: 'Los apellidos deben tener entre 2 y 100 caracteres' })
  lastName: string;

  /** Celular de 9 dígitos que empieza con 9. */
  @Trim()
  @Matches(PHONE_REGEX, { message: 'El celular debe tener 9 dígitos y empezar con 9' })
  phone: string;

  @NormalizeEmail()
  @IsEmail({}, { message: 'El correo no es válido' })
  @Length(5, 150)
  email: string;

  /** Mínimo 8 caracteres, con al menos una letra y un número. */
  @IsString()
  @Matches(PASSWORD_REGEX, {
    message: 'La contraseña debe tener entre 8 y 72 caracteres, con al menos una letra y un número',
  })
  password: string;

  /** Número de suministro que figura en el recibo (opcional). */
  @IsOptional()
  @Trim()
  @Matches(SUPPLY_NUMBER_REGEX, { message: 'El suministro debe tener entre 6 y 12 dígitos' })
  supplyNumber?: string;

  /** Sector donde vive: define qué avisos de corte recibe. */
  @IsOptional()
  @IsUUID('4', { message: 'Sector inválido' })
  sectorId?: string;

  /** Aceptación expresa de la política de privacidad. */
  @IsBoolean()
  @Equals(true, { message: 'Debes aceptar la política de privacidad' })
  acceptPrivacyPolicy: boolean;
}
