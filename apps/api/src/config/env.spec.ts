import { validateEnv } from './env';

describe('validateEnv', () => {
  const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db' };

  it('aplica valores por defecto de negocio', () => {
    const env = validateEnv(base);
    expect(env.CLAIM_RESPONSE_BUSINESS_DAYS).toBe(15);
    expect(env.ANOMALY_THRESHOLD_PERCENT).toBe(40);
    expect(env.OUTAGE_NOTICE_HOURS).toBe(48);
  });

  it('falla si falta DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('rechaza un límite de subida mayor a 5 MB', () => {
    expect(() => validateEnv({ ...base, MAX_UPLOAD_MB: '10' })).toThrow(/MAX_UPLOAD_MB/);
  });
});
