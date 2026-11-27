import { UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import {
  asPrisma,
  buildUser,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import { hashToken, TokenService } from './token.service';

describe('TokenService', () => {
  let prisma: PrismaMock;
  let jwt: { signAsync: jest.Mock };
  let service: TokenService;
  const meta = { ip: '10.0.0.1', userAgent: 'jest' };

  beforeEach(() => {
    prisma = createPrismaMock();
    jwt = { signAsync: jest.fn().mockResolvedValue('jwt-token') };
    service = new TokenService(
      asPrisma(prisma),
      jwt as unknown as JwtService,
      createConfigMock() as never,
    );
    prisma.refreshToken.create.mockImplementation(({ data }) =>
      Promise.resolve({ id: 'rt-new', ...data }),
    );
  });

  it('firma el access token con el id y el rol', async () => {
    await service.signAccessToken({ id: 'u-1', role: { name: 'ADMIN' } });
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 'u-1', role: 'ADMIN' }, { expiresIn: 900 });
  });

  it('guarda solo el hash del refresh token, nunca el valor', async () => {
    const issued = await service.issueRefreshToken('u-1', meta);

    const stored = prisma.refreshToken.create.mock.calls[0][0].data;
    expect(stored.tokenHash).toBe(hashToken(issued.token));
    expect(JSON.stringify(stored)).not.toContain(issued.token);
    expect(issued.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
  });

  it('rechaza un refresh token desconocido', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue(null);
    await expect(service.rotate('desconocido', meta)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rota un token válido: revoca el anterior y enlaza el nuevo', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      userId: 'u-1',
      revokedAt: null,
      replacedById: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: buildUser(),
    });
    prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.rotate('token-valido', meta);

    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { id: 'rt-old', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
    expect(prisma.refreshToken.update).toHaveBeenCalledWith({
      where: { id: 'rt-old' },
      data: { replacedById: 'rt-new' },
    });
    expect(result.refresh.id).toBe('rt-new');
  });

  it('ante la reutilización de un token rotado hace tiempo revoca todas las sesiones', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      userId: 'u-1',
      revokedAt: new Date(Date.now() - 5 * 60_000),
      replacedById: 'rt-2',
      expiresAt: new Date(Date.now() + 60_000),
      user: buildUser(),
    });

    await expect(service.rotate('robado', meta)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u-1', revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('no revoca todo si dos pestañas refrescan a la vez (margen de gracia)', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      userId: 'u-1',
      revokedAt: new Date(Date.now() - 2_000),
      replacedById: 'rt-2',
      expiresAt: new Date(Date.now() + 60_000),
      user: buildUser(),
    });

    await expect(service.rotate('concurrente', meta)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('rechaza tokens de usuarios desactivados', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      userId: 'u-1',
      revokedAt: null,
      replacedById: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: buildUser({ isActive: false }),
    });
    await expect(service.rotate('token', meta)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
