#!/bin/sh
# Aplica migraciones y seed (idempotente) antes de iniciar la API.
set -e

if [ "${RUN_MIGRATIONS_ON_START:-true}" = "true" ]; then
  echo "[aquagest] Aplicando migraciones..."
  npx prisma migrate deploy
fi

if [ "${RUN_SEED_ON_START:-true}" = "true" ]; then
  echo "[aquagest] Ejecutando seed..."
  npx tsx prisma/seed.ts
fi

exec "$@"
