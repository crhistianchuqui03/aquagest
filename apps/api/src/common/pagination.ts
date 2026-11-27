import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { Paginated } from '@aquagest/shared';

/** Parámetros de paginación comunes a todos los listados. */
export class PaginationQueryDto {
  /** Página (desde 1). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  /** Elementos por página (máx. 100). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 20;
}

export function toSkipTake({ page, pageSize }: PaginationQueryDto) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function paginated<T>(
  items: T[],
  total: number,
  { page, pageSize }: PaginationQueryDto,
): Paginated<T> {
  return { items, total, page, pageSize };
}
