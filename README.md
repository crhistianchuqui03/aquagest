# AquaGest

Plataforma de gestión del servicio de agua para la **EPS SEDA Juliaca** (Juliaca, Puno, Perú).
PWA con dos frentes: **App Ciudadana** (móvil primero) y **Panel de Operaciones** (escritorio).

> Estado: **Fase 0** completada — monorepo, Docker, base de datos PostGIS, esquema Prisma y seed.

---

## Inicio rápido

Requisitos: Docker Desktop (o Docker Engine + Compose v2).

```bash
docker compose up --build
```

No hace falta crear `.env`: todas las variables tienen valores por defecto para desarrollo.
Al arrancar, la API aplica las migraciones y ejecuta el seed (idempotente) automáticamente.

| Servicio          | URL                                        |
| ----------------- | ------------------------------------------ |
| Web (PWA)         | http://localhost:8080                      |
| API               | http://localhost:3000/api                  |
| Swagger / OpenAPI | http://localhost:3000/api/docs             |
| Salud del sistema | http://localhost:3000/api/health           |
| Consola MinIO     | http://localhost:9101                      |
| PostgreSQL        | `localhost:5432` (aquagest / aquagest_dev) |

La web también expone la API en `http://localhost:8080/api` (nginx hace de proxy, mismo origen).

### Usuarios de prueba (seed)

Contraseña de todos: **`AquaGest#2026`** — solo para desarrollo.

| Rol        | Correo                    | DNI      |
| ---------- | ------------------------- | -------- |
| ADMIN      | admin@aquagest.local      | 70000001 |
| SUPERVISOR | supervisor@aquagest.local | 70000002 |
| OPERADOR   | operador@aquagest.local   | 70000003 |
| CIUDADANO  | ciudadano@aquagest.local  | 70000004 |

El inicio de sesión llega en la Fase 1.

---

## Arquitectura

```
                ┌─────────────────────────── docker compose ───────────────────────────┐
  Celular /     │                                                                       │
  navegador ───▶│  web (nginx :80 → host :8080)                                         │
                │   ├─ /          React 18 PWA (estáticos)                              │
                │   └─ /api/*  ──proxy──▶ api (NestJS :3000)                            │
                │                           ├─ Prisma ─────▶ db (PostgreSQL 16 + PostGIS)│
                │                           └─ S3 SDK ─────▶ minio (fotos, :9000)        │
                └───────────────────────────────────────────────────────────────────────┘
```

**Monorepo (pnpm workspaces)**

```
aquagest/
├── apps/
│   ├── web/              # React + Vite + Tailwind + TanStack Query (ciudadano y panel)
│   └── api/              # NestJS, módulos por dominio
│       ├── prisma/
│       │   ├── schema.prisma
│       │   ├── migrations/   # SQL versionado (incluye triggers PostGIS)
│       │   ├── sql/          # SQL fuente que Prisma no puede expresar
│       │   └── seed.ts
│       └── src/
│           ├── config/       # validación de variables de entorno (Zod)
│           ├── prisma/       # PrismaService global
│           └── health/       # /api/health
├── packages/shared/      # enums, constantes de negocio y tipos compartidos
├── docker-compose.yml
└── .env.example
```

Cada dominio (auth, sectores, cortes, incidencias, reclamos, lecturas, notificaciones,
auditoría) será un módulo NestJS propio con controlador → servicio → Prisma.

### Decisiones técnicas

- **Geometrías vía triggers.** `Sector.geom` y `Incidencia.location` son columnas PostGIS que
  Prisma no puede escribir. La app guarda GeoJSON (sectores) o lat/lng (incidencias), y los
  triggers de la BD calculan la geometría. Además, **si una incidencia llega sin sector, el
  trigger lo asigna** con `ST_Contains`. Así el código de la app no tiene SQL geográfico para
  escribir datos, y las consultas espaciales usan índices **GiST**.
- **Restricciones en la BD.** Checks de rango de coordenadas, día de la semana 1–7, formato
  `HH:mm`, `fin > inicio` en cortes, tamaño máximo de foto (5 MB) y que cada entrada del
  historial apunte a un reclamo **o** a una incidencia.
- **Código de reclamo.** `Reclamo.sequence` es un correlativo de la BD (sin colisiones con
  concurrencia); el código `AQG-AAAA-NNNNNN` se deriva de él (`formatClaimCode` en `shared`).
- **Sincronización offline idempotente.** `Incidencia.clientId` (único) permite que la PWA
  reintente el envío sin crear duplicados.
- **Avisos de corte sin duplicados.** `Notificacion` tiene `@@unique([outageId, userId, channel])`.
- **Ley N.º 29733.** `Usuario.consentAcceptedAt` y `consentVersion` guardan la evidencia del
  consentimiento; se piden solo los datos mínimos.
- **`bcryptjs` en lugar de `bcrypt`.** Mismo algoritmo y formato de hash, pero en JS puro: no
  necesita compilar binarios nativos en Docker.
- **MinIO: imagen `bitnamilegacy/minio`.** MinIO dejó de publicar imágenes oficiales en Docker
  Hub y Quay. Esta imagen congelada ofrece la misma API S3 y crea el bucket al iniciar. Para
  producción se recomienda un S3 gestionado o una alternativa mantenida (Garage, SeaweedFS); el
  código usará el SDK S3 estándar, así que solo cambian las variables de entorno.

### Modelo de datos

| Entidad                 | Propósito                                                          |
| ----------------------- | ------------------------------------------------------------------ |
| `Rol`, `Usuario`        | Identidad, rol y consentimiento de datos personales                |
| `Suministro`            | Número de suministro del recibo, titular y sector                  |
| `Sector`                | Barrio/zona con polígono (GeoJSON + geometría PostGIS)             |
| `HorarioAbastecimiento` | Turnos de agua por día de la semana                                |
| `CorteProgramado`       | Cortes con control de aviso de 48 h (`notifiedAt`)                 |
| `Incidencia`            | Reporte ciudadano con punto geográfico, cuadrilla y estado         |
| `FotoIncidencia`        | Hasta 3 fotos por incidencia (clave en el almacenamiento)          |
| `Reclamo`               | Reclamo formal con código, plazo (`dueDate`) y respuesta           |
| `HistorialEstado`       | Línea de tiempo de reclamos e incidencias (+ comentarios internos) |
| `Cuadrilla`             | Equipos de campo                                                   |
| `LecturaMedidor`        | Lecturas con foto y resultado del análisis de consumo anómalo      |
| `Notificacion`          | Avisos por Web Push / WhatsApp (simulado) / in-app                 |
| `Auditoria`             | Quién cambió qué y cuándo (antes/después en JSON)                  |

Estados de incidencia (propuestos): `REPORTADA → EN_REVISION → ASIGNADA → EN_ATENCION →
RESUELTA / DESCARTADA`.

---

## Variables de entorno

Todas están documentadas en [`.env.example`](.env.example). Para cambiarlas:

```bash
cp .env.example .env   # edita y vuelve a ejecutar docker compose up
```

Las más importantes: credenciales de PostgreSQL y MinIO, secretos JWT, `CORS_ORIGINS`, límites de
peticiones (`THROTTLE_*`) y reglas de negocio (`CLAIM_RESPONSE_BUSINESS_DAYS=15`,
`ANOMALY_THRESHOLD_PERCENT=40`, `OUTAGE_NOTICE_HOURS=48`). La API valida las variables al
arrancar y no inicia si alguna es inválida.

---

## Desarrollo local (sin Docker para la app)

Requisitos: Node 20.11+ y pnpm 9 (`corepack enable`).

```bash
pnpm install
docker compose up -d db minio          # solo la infraestructura
cp apps/api/.env.example apps/api/.env # ajusta la clave a la de tu BD
pnpm --filter @aquagest/shared build
pnpm --filter @aquagest/api exec prisma migrate deploy
pnpm db:seed
pnpm dev:api                           # http://localhost:3000/api
pnpm dev:web                           # http://localhost:5173 (proxy /api → 3000)
```

Para cambiar el esquema: edita `schema.prisma` y ejecuta
`pnpm --filter @aquagest/api prisma:migrate:dev --name <cambio>`.

## Calidad

```bash
pnpm lint            # ESLint
pnpm format:check    # Prettier
pnpm test            # Jest (api) + Vitest (web)
```

---

## Cómo probar la Fase 0

1. `docker compose up --build` y espera a que `api` esté `healthy` (`docker compose ps`).
2. Abre http://localhost:8080: debe mostrar API operativa, BD conectada y la versión de PostGIS.
3. Abre http://localhost:3000/api/docs: Swagger con el endpoint de salud.
4. Revisa los datos geográficos:

   ```bash
   docker compose exec db psql -U aquagest -d aquagest -c \
     "SELECT i.type, s.name AS sector, ST_AsText(i.location) FROM incidencias i JOIN sectores s ON s.id = i.sector_id;"
   ```

   Cada incidencia demo debe tener su sector asignado automáticamente por el trigger PostGIS.

5. Reinicia la API (`docker compose restart api`): el seed indica que los datos demo ya existían
   y no duplica nada.

## Hoja de ruta

| Fase | Contenido                                                | Estado |
| ---- | -------------------------------------------------------- | ------ |
| 0    | Monorepo, Docker, BD, Prisma, seed de Juliaca            | ✅     |
| 1    | Autenticación JWT (access + refresh) y roles             |        |
| 2    | Sectores, horarios, cortes programados y notificaciones  |        |
| 3    | Incidencias con fotos, GPS y mapa                        |        |
| 4    | Reclamos con código, línea de tiempo y control de plazos |        |
| 5    | Lectura de medidor y consumo anómalo                     |        |
| 6    | Dashboard, exportación CSV y auditoría                   |        |
| 7    | PWA offline, pruebas, documentación y guía de despliegue |        |
