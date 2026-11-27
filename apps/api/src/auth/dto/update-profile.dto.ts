import { IsOptional, IsUUID, Matches, ValidateIf } from 'class-validator';
import { PHONE_REGEX } from '@aquagest/shared';
import { Trim } from '../../common/transforms';

/** Datos que el propio usuario puede cambiar. */
export class UpdateProfileDto {
  /** Sector donde vive (define qué avisos de corte recibe). null lo quita. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Sector inválido' })
  sectorId?: string | null;

  @IsOptional()
  @Trim()
  @Matches(PHONE_REGEX, { message: 'El celular debe tener 9 dígitos y empezar con 9' })
  phone?: string;
}
