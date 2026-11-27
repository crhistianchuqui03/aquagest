import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { RoleName } from '@aquagest/shared';
import { IS_PUBLIC_KEY, ROLES_KEY } from '../decorators';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

const secret = 'x'.repeat(32);
const jwt = new JwtService({
  secret,
  signOptions: { issuer: 'aquagest' },
  verifyOptions: { issuer: 'aquagest' },
});

function contextFor(request: Record<string, unknown>, metadata: Record<string, unknown> = {}) {
  const reflector = new Reflector();
  jest.spyOn(reflector, 'getAllAndOverride').mockImplementation((key) => metadata[key as string]);
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { reflector, context };
}

describe('JwtAuthGuard', () => {
  it('deja pasar rutas públicas sin token', async () => {
    const { reflector, context } = contextFor({ headers: {} }, { [IS_PUBLIC_KEY]: true });
    await expect(new JwtAuthGuard(reflector, jwt).canActivate(context)).resolves.toBe(true);
  });

  it('rechaza peticiones sin token', async () => {
    const { reflector, context } = contextFor({ headers: {} });
    await expect(new JwtAuthGuard(reflector, jwt).canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('adjunta el usuario cuando el token es válido', async () => {
    const token = await jwt.signAsync({ sub: 'u-1', role: 'OPERADOR' });
    const request: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    const { reflector, context } = contextFor(request);

    await expect(new JwtAuthGuard(reflector, jwt).canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: 'u-1', role: 'OPERADOR' });
  });

  it('rechaza tokens firmados con otro secreto', async () => {
    const forged = await new JwtService({ secret: 'y'.repeat(32) }).signAsync(
      { sub: 'u-1', role: 'ADMIN' },
      { issuer: 'aquagest' },
    );
    const { reflector, context } = contextFor({ headers: { authorization: `Bearer ${forged}` } });
    await expect(new JwtAuthGuard(reflector, jwt).canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});

describe('RolesGuard', () => {
  const run = (role: RoleName | undefined, roles?: RoleName[]) => {
    const { reflector, context } = contextFor(
      { user: role ? { id: 'u-1', role } : undefined },
      { [ROLES_KEY]: roles },
    );
    return new RolesGuard(reflector).canActivate(context);
  };

  it('permite el acceso si la ruta no exige roles', () => {
    expect(run('CIUDADANO')).toBe(true);
  });

  it('permite el acceso con un rol autorizado', () => {
    expect(run('ADMIN', ['ADMIN'])).toBe(true);
  });

  it('niega el acceso a un ciudadano en una ruta de ADMIN', () => {
    expect(() => run('CIUDADANO', ['ADMIN'])).toThrow(ForbiddenException);
  });
});
