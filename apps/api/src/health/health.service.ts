import { Injectable } from '@nestjs/common';
import type { HealthStatus } from '@aquagest/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthStatus> {
    const timestamp = new Date().toISOString();
    try {
      const rows = await this.prisma.$queryRaw<{ version: string }[]>`
        SELECT postgis_lib_version() AS version`;
      return { status: 'ok', database: 'up', postgis: rows[0]?.version ?? null, timestamp };
    } catch {
      return { status: 'error', database: 'down', postgis: null, timestamp };
    }
  }
}
