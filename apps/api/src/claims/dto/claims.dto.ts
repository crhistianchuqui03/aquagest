import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, ValidateIf } from 'class-validator';
import {
  CLAIM_CATEGORIES,
  CLAIM_STATUSES,
  type ClaimCategory,
  type ClaimStatus,
} from '@aquagest/shared';
import { PaginationQueryDto } from '../../common/pagination';
import { Trim } from '../../common/transforms';

const toBoolean = () => Transform(({ value }) => value === true || value === 'true');

/** Campos del formulario multipart; los adjuntos llegan en "attachments". */
export class CreateClaimDto {
  @IsIn(CLAIM_CATEGORIES, { message: 'Categoría inválida' })
  category: ClaimCategory;

  @Trim()
  @IsString()
  @Length(5, 200, { message: 'El asunto debe tener entre 5 y 200 caracteres' })
  subject: string;

  @Trim()
  @IsString()
  @Length(20, 2000, { message: 'Describe tu reclamo con 20 a 2000 caracteres' })
  description: string;

  /** Suministro al que se refiere (debe ser del ciudadano). */
  @IsOptional()
  @IsUUID('4', { message: 'Suministro inválido' })
  supplyId?: string;
}

export class ListClaimsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(CLAIM_STATUSES)
  status?: ClaimStatus;

  @IsOptional()
  @IsIn(CLAIM_CATEGORIES)
  category?: ClaimCategory;

  /** Solo los que están en trámite. */
  @IsOptional()
  @toBoolean()
  @IsBoolean()
  open?: boolean;

  /** Solo los vencidos (en trámite y pasada la fecha límite). */
  @IsOptional()
  @toBoolean()
  @IsBoolean()
  overdue?: boolean;

  /** Solo los asignados a quien consulta. */
  @IsOptional()
  @toBoolean()
  @IsBoolean()
  mine?: boolean;

  /** Código, asunto o DNI del ciudadano. */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}

export class AdvanceClaimDto {
  @IsIn(['EN_REVISION', 'EN_ATENCION'], { message: 'Estado inválido' })
  status: 'EN_REVISION' | 'EN_ATENCION';

  /** Nota visible para el ciudadano (p. ej. qué se está revisando). */
  @IsOptional()
  @Trim()
  @IsString()
  @Length(3, 500)
  comment?: string;
}

export class RespondClaimDto {
  @IsIn(['RESUELTO', 'RECHAZADO'], { message: 'La decisión debe ser RESUELTO o RECHAZADO' })
  decision: 'RESUELTO' | 'RECHAZADO';

  /** Respuesta formal que recibe el ciudadano. */
  @Trim()
  @IsString()
  @Length(20, 3000, { message: 'La respuesta formal debe tener entre 20 y 3000 caracteres' })
  response: string;
}

export class AssignClaimDto {
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4', { message: 'Usuario inválido' })
  userId: string | null;
}

export class ClaimCommentDto {
  @Trim()
  @IsString()
  @Length(2, 1000, { message: 'El comentario debe tener entre 2 y 1000 caracteres' })
  text: string;
}
