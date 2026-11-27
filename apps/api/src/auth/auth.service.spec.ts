import { ConflictException, UnauthorizedException } from '@nestjs/common';
import {
  asPrisma,
  buildUser,
  createAuditMock,
  createConfigMock,
  createPrismaMock,
  type PrismaMock,
} from '../../test/mocks';
import { AuthService } from './auth.service';
import type { RegisterDto } from './dto/register.dto';
import type { TokenService } from './token.service';

// bcrypt real tarda ~250 ms por hash; en las pruebas se simula.
jest.mock('./password', () => ({
  hashPassword: jest.fn(async (plain: string) => `hash:${plain}`),
  verifyPassword: jest.fn(async (plain: string, hash: string) => hash === `hash:${plain}`),
  DUMMY_PASSWORD_HASH: 'hash:__dummy__',
}));

describe('AuthService', () => {
  let prisma: PrismaMock;
  let audit: ReturnType<typeof createAuditMock>;
  let tokens: {
    signAccessToken: jest.Mock;
    issueRefreshToken: jest.Mock;
    accessTtlSeconds: number;
  };
  let service: AuthService;
  const meta = { ip: '10.0.0.1', userAgent: 'jest' };

  const registerDto: RegisterDto = {
    dni: '71234567',
    firstName: 'Rosa',
    lastName: 'Ccama',
    phone: '987654321',
    email: 'rosa@example.com',
    password: 'Clave1234',
    acceptPrivacyPolicy: true,
  };

  beforeEach(() => {
    prisma = createPrismaMock();
    audit = createAuditMock();
    tokens = {
      signAccessToken: jest.fn().mockResolvedValue('access'),
      issueRefreshToken: jest
        .fn()
        .mockResolvedValue({ id: 'rt', token: 'refresh', expiresAt: new Date() }),
      accessTtlSeconds: 900,
    };
    service = new AuthService(
      asPrisma(prisma),
      tokens as unknown as TokenService,
      audit,
      createConfigMock() as never,
    );
    prisma.rol.findUniqueOrThrow.mockResolvedValue({ id: 'rol-CIUDADANO', name: 'CIUDADANO' });
  });

  describe('register', () => {
    it('crea un ciudadano con consentimiento, lo audita y abre sesión', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);
      prisma.usuario.create.mockImplementation(({ data }) =>
        Promise.resolve(buildUser({ ...data, id: 'u-new' })),
      );

      const result = await service.register(registerDto, meta);

      const data = prisma.usuario.create.mock.calls[0][0].data;
      expect(data.roleId).toBe('rol-CIUDADANO');
      expect(data.passwordHash).toBe('hash:Clave1234');
      expect(data.consentAcceptedAt).toBeInstanceOf(Date);
      expect(data.consentVersion).toBe('2026-01');
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REGISTRO', entityId: 'u-new' }),
        prisma,
      );
      expect(result.session.accessToken).toBe('access');
      expect(result.session.user).not.toHaveProperty('passwordHash');
      expect(result.refresh.token).toBe('refresh');
    });

    it('rechaza un DNI ya registrado', async () => {
      prisma.usuario.findFirst.mockResolvedValue({ dni: registerDto.dni });
      await expect(service.register(registerDto, meta)).rejects.toThrow(
        'Ya existe una cuenta con ese DNI',
      );
      expect(prisma.usuario.create).not.toHaveBeenCalled();
    });

    it('rechaza un suministro que ya pertenece a otra cuenta', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);
      prisma.usuario.create.mockResolvedValue(buildUser({ id: 'u-new' }));
      prisma.suministro.findUnique.mockResolvedValue({ id: 's-1', ownerId: 'otro-usuario' });

      await expect(
        service.register({ ...registerDto, supplyNumber: '10045872' }, meta),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('crea el suministro si todavía no existe', async () => {
      prisma.usuario.findFirst.mockResolvedValue(null);
      prisma.usuario.create.mockResolvedValue(buildUser({ id: 'u-new' }));
      prisma.suministro.findUnique.mockResolvedValue(null);

      await service.register({ ...registerDto, supplyNumber: '20000001' }, meta);

      expect(prisma.suministro.create).toHaveBeenCalledWith({
        data: { number: '20000001', ownerId: 'u-new', sectorId: null },
      });
    });
  });

  describe('login', () => {
    it('inicia sesión con DNI y registra el acceso', async () => {
      prisma.usuario.findUnique.mockResolvedValue(buildUser());

      const result = await service.login({ identifier: '70000004', password: 'Clave1234' }, meta);

      expect(prisma.usuario.findUnique).toHaveBeenCalledWith({
        where: { dni: '70000004' },
        include: { role: true },
      });
      expect(prisma.usuario.update).toHaveBeenCalledWith({
        where: { id: 'u-1' },
        data: { lastLoginAt: expect.any(Date) },
      });
      expect(audit.logSafe).toHaveBeenCalledWith(expect.objectContaining({ action: 'LOGIN' }));
      expect(result.session.user.role).toBe('CIUDADANO');
    });

    it('busca por correo en minúsculas', async () => {
      prisma.usuario.findUnique.mockResolvedValue(buildUser());
      await service.login({ identifier: 'Luis@Example.com', password: 'Clave1234' }, meta);
      expect(prisma.usuario.findUnique).toHaveBeenCalledWith({
        where: { email: 'luis@example.com' },
        include: { role: true },
      });
    });

    it('da el mismo error si la cuenta no existe o la contraseña es incorrecta', async () => {
      prisma.usuario.findUnique.mockResolvedValueOnce(null);
      const noUser = service.login({ identifier: '79999999', password: 'Clave1234' }, meta);
      await expect(noUser).rejects.toThrow('Correo, DNI o contraseña incorrectos');

      prisma.usuario.findUnique.mockResolvedValueOnce(buildUser());
      const badPassword = service.login({ identifier: '70000004', password: 'Otra1234' }, meta);
      await expect(badPassword).rejects.toThrow('Correo, DNI o contraseña incorrectos');
      expect(audit.logSafe).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOGIN_FALLIDO' }),
      );
    });

    it('rechaza cuentas desactivadas aunque la contraseña sea correcta', async () => {
      prisma.usuario.findUnique.mockResolvedValue(buildUser({ isActive: false }));
      await expect(
        service.login({ identifier: '70000004', password: 'Clave1234' }, meta),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(tokens.issueRefreshToken).not.toHaveBeenCalled();
    });
  });
});
