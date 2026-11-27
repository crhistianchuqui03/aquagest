import { validateEnv } from './env';

describe('validateEnv', () => {
  const base = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    JWT_ACCESS_SECRET: 'x'.repeat(32),
  };

  it('aplica valores por defecto de negocio y de autenticación', () => {
    const env = validateEnv(base);
    expect(env.CLAIM_RESPONSE_BUSINESS_DAYS).toBe(15);
    expect(env.ANOMALY_THRESHOLD_PERCENT).toBe(40);
    expect(env.OUTAGE_NOTICE_HOURS).toBe(48);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.COOKIE_SECURE).toBe(false);
  });

  it('convierte COOKIE_SECURE a booleano', () => {
    expect(validateEnv({ ...base, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
  });

  it('falla si falta DATABASE_URL', () => {
    expect(() => validateEnv({ JWT_ACCESS_SECRET: 'x'.repeat(32) })).toThrow(/DATABASE_URL/);
  });

  it('rechaza un secreto JWT corto', () => {
    expect(() => validateEnv({ ...base, JWT_ACCESS_SECRET: 'corto' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rechaza un límite de subida mayor a 5 MB', () => {
    expect(() => validateEnv({ ...base, MAX_UPLOAD_MB: '10' })).toThrow(/MAX_UPLOAD_MB/);
  });
});
