import { HealthService } from './health.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('HealthService', () => {
  it('devuelve "ok" con la versión de PostGIS cuando la BD responde', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ version: '3.4.3' }]) };
    const service = new HealthService(prisma as unknown as PrismaService);

    const result = await service.check();

    expect(result).toMatchObject({ status: 'ok', database: 'up', postgis: '3.4.3' });
  });

  it('devuelve "error" cuando la BD no responde', async () => {
    const prisma = { $queryRaw: jest.fn().mockRejectedValue(new Error('sin conexión')) };
    const service = new HealthService(prisma as unknown as PrismaService);

    const result = await service.check();

    expect(result).toMatchObject({ status: 'error', database: 'down', postgis: null });
  });
});
