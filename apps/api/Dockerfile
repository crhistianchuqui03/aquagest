# API de AquaGest. Contexto de build: raíz del monorepo.
FROM node:20.18.1-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@9.12.3 --activate
WORKDIR /repo

FROM base AS build
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @aquagest/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @aquagest/shared build \
  && pnpm --filter @aquagest/api exec prisma generate \
  && pnpm --filter @aquagest/api build

FROM build AS runtime
ENV NODE_ENV=production
WORKDIR /repo/apps/api
RUN chmod +x docker-entrypoint.sh
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/main.js"]
