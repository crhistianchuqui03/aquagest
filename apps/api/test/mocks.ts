import type { ConfigService } from '@nestjs/config';
import type { RoleName } from '@aquagest/shared';
import type { AuditService } from '../src/audit/audit.service';
import type { PrismaService } from '../src/prisma/prisma.service';
import type { UserWithRole } from '../src/users/user.mapper';

type MockModel = Record<string, jest.Mock>;
const model = (...methods: string[]): MockModel =>
  Object.fromEntries(methods.map((m) => [m, jest.fn()]));

/** Prisma simulado: $transaction ejecuta el callback con el mismo mock. */
export function createPrismaMock() {
  const prisma = {
    usuario: model(
      'findFirst',
      'findUnique',
      'findUniqueOrThrow',
      'findMany',
      'count',
      'create',
      'update',
    ),
    rol: model('findUniqueOrThrow'),
    sector: model('findFirst', 'findUnique', 'findMany', 'count', 'create', 'update'),
    suministro: model('findUnique', 'findFirst', 'findMany', 'create', 'update'),
    refreshToken: model('findUnique', 'create', 'update', 'updateMany'),
    auditoria: model('create', 'findMany', 'count'),
    corteProgramado: model('findUnique', 'findMany', 'count', 'create', 'update', 'updateMany'),
    notificacion: model(
      'createMany',
      'create',
      'update',
      'updateMany',
      'findMany',
      'count',
      'groupBy',
    ),
    horarioAbastecimiento: model('deleteMany', 'createMany', 'findMany'),
    pushSubscription: model('findMany', 'upsert', 'deleteMany', 'updateMany'),
    incidencia: model('findUnique', 'findMany', 'count', 'create', 'update', 'groupBy'),
    reclamo: model('findUnique', 'findMany', 'count', 'create', 'update', 'groupBy'),
    adjuntoReclamo: model('findFirst'),
    lecturaMedidor: model('findMany', 'findFirst', 'create', 'count'),
    fotoIncidencia: model('findFirst'),
    historialEstado: model('create'),
    cuadrilla: model('findFirst', 'findUnique', 'findMany', 'create', 'update'),
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((arg: unknown) =>
    typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as []),
  );
  return prisma;
}

export type PrismaMock = ReturnType<typeof createPrismaMock>;
export const asPrisma = (mock: PrismaMock) => mock as unknown as PrismaService;

export function createConfigMock(values: Record<string, unknown> = {}) {
  const defaults: Record<string, unknown> = {
    JWT_ACCESS_TTL_SECONDS: 900,
    REFRESH_TOKEN_TTL_DAYS: 7,
    CONSENT_VERSION: '2026-01',
    COOKIE_SECURE: false,
    OUTAGE_NOTICE_HOURS: 48,
    SCHEDULER_ENABLED: true,
    WHATSAPP_ENABLED: false,
  };
  return {
    get: jest.fn((key: string) => ({ ...defaults, ...values })[key]),
  } as unknown as ConfigService;
}

export function createAuditMock() {
  return { log: jest.fn(), logSafe: jest.fn() } as unknown as AuditService & {
    log: jest.Mock;
    logSafe: jest.Mock;
  };
}

export function buildUser(
  overrides: Partial<UserWithRole> & { roleName?: RoleName } = {},
): UserWithRole {
  const { roleName = 'CIUDADANO', ...rest } = overrides;
  const now = new Date('2026-11-01T10:00:00Z');
  return {
    id: 'u-1',
    dni: '70000004',
    firstName: 'Luis',
    lastName: 'Mamani',
    phone: '951000004',
    email: 'luis@example.com',
    passwordHash: 'hash:Clave1234',
    isActive: true,
    consentAcceptedAt: now,
    consentVersion: '2026-01',
    roleId: `rol-${roleName}`,
    sectorId: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
    role: {
      id: `rol-${roleName}`,
      name: roleName,
      description: null,
      createdAt: now,
      updatedAt: now,
    },
    ...rest,
  };
}
