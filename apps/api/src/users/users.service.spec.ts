import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  asPrisma,
  buildUser,
  createAuditMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import type { TokenService } from '../auth/token.service';
import { UsersService } from './users.service';

jest.mock('../auth/password', () => ({ hashPassword: jest.fn(async (p: string) => `hash:${p}`) }));

describe('UsersService', () => {
  let prisma: PrismaMock;
  let audit: ReturnType<typeof createAuditMock>;
  let tokens: { revokeAllForUser: jest.Mock };
  let service: UsersService;
  const admin = { id: 'admin-1', role: 'ADMIN' as const };
  const meta = { ip: null, userAgent: null };

  beforeEach(() => {
    prisma = createPrismaMock();
    audit = createAuditMock();
    tokens = { revokeAllForUser: jest.fn() };
    service = new UsersService(asPrisma(prisma), audit, tokens as unknown as TokenService);
  });

  it('pagina el listado', async () => {
    prisma.usuario.findMany.mockResolvedValue([buildUser()]);
    prisma.usuario.count.mockResolvedValue(41);

    const result = await service.list({ page: 3, pageSize: 20 });

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 40, take: 20 }),
    );
    expect(result).toMatchObject({ total: 41, page: 3, pageSize: 20 });
    expect(result.items[0]).not.toHaveProperty('passwordHash');
  });

  it('un administrador no puede desactivarse a sí mismo', async () => {
    prisma.usuario.findUnique.mockResolvedValue(buildUser({ id: admin.id, roleName: 'ADMIN' }));
    await expect(service.update(admin.id, { isActive: false }, admin, meta)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('responde 404 si el usuario no existe', async () => {
    prisma.usuario.findUnique.mockResolvedValue(null);
    await expect(service.update('nada', { isActive: false }, admin, meta)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('al cambiar el rol cierra las sesiones y audita el antes/después', async () => {
    const before = buildUser({ id: 'u-2', roleName: 'CIUDADANO' });
    prisma.usuario.findUnique.mockResolvedValue(before);
    prisma.rol.findUniqueOrThrow.mockResolvedValue({ id: 'rol-OPERADOR', name: 'OPERADOR' });
    prisma.usuario.update.mockResolvedValue(buildUser({ id: 'u-2', roleName: 'OPERADOR' }));

    const result = await service.update('u-2', { role: 'OPERADOR' }, admin, meta);

    expect(result.role).toBe('OPERADOR');
    expect(tokens.revokeAllForUser).toHaveBeenCalledWith('u-2', prisma);
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: admin.id,
        action: 'ACTUALIZAR',
        before: expect.objectContaining({ role: 'CIUDADANO' }),
        after: expect.objectContaining({ role: 'OPERADOR' }),
      }),
      prisma,
    );
  });

  it('cambiar solo el sector no cierra sesiones', async () => {
    prisma.usuario.findUnique.mockResolvedValue(buildUser({ id: 'u-2' }));
    prisma.usuario.update.mockResolvedValue(buildUser({ id: 'u-2', sectorId: 's-1' }));

    await service.update('u-2', { sectorId: 's-1' }, admin, meta);

    expect(tokens.revokeAllForUser).not.toHaveBeenCalled();
  });
});
