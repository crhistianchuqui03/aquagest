import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import {
  DNI_REGEX,
  PASSWORD_REGEX,
  PHONE_REGEX,
  ROLE_NAMES,
  STAFF_ROLES,
  type RoleName,
} from '@aquagest/shared';
import { PaginationQueryDto } from '../../common/pagination';
import { NormalizeEmail, Trim } from '../../common/transforms';

export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(ROLE_NAMES, { message: 'Rol inválido' })
  role?: RoleName;

  /** Busca por nombre, apellido, DNI o correo. */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}

/** Alta de personal de SEDA (los ciudadanos se registran solos). */
export class CreateStaffDto {
  @Trim()
  @Matches(DNI_REGEX, { message: 'El DNI debe tener 8 dígitos' })
  dni: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  firstName: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  lastName: string;

  @Trim()
  @Matches(PHONE_REGEX, { message: 'El celular debe tener 9 dígitos y empezar con 9' })
  phone: string;

  @NormalizeEmail()
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  /** Contraseña temporal que el trabajador deberá cambiar. */
  @Matches(PASSWORD_REGEX, {
    message: 'La contraseña debe tener entre 8 y 72 caracteres, con al menos una letra y un número',
  })
  password: string;

  @IsIn(STAFF_ROLES, { message: 'El rol debe ser OPERADOR, SUPERVISOR o ADMIN' })
  role: RoleName;
}

export class UpdateUserDto {
  @IsOptional()
  @IsIn(ROLE_NAMES, { message: 'Rol inválido' })
  role?: RoleName;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  /** null quita el sector asignado. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Sector inválido' })
  sectorId?: string | null;
}
