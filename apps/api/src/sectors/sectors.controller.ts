import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SectorOption } from '@aquagest/shared';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Fase 1: solo el listado público que necesita el formulario de registro.
 * El CRUD completo con polígonos y horarios llega en la Fase 2.
 */
@ApiTags('Sectores')
@Controller('sectors')
export class SectorsController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('options')
  @ApiOperation({ summary: 'Sectores activos para listas desplegables (público)' })
  options(): Promise<SectorOption[]> {
    return this.prisma.sector.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
}
