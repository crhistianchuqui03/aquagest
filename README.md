# AquaGest

Plataforma de gestión del servicio de agua para la **EPS SEDA Juliaca** (Juliaca, Puno, Perú).
PWA con dos frentes: **App Ciudadana** (móvil primero) y **Panel de Operaciones** (escritorio).

> Estado: **Fase 1** completada — autenticación JWT con refresh rotativo, roles, registro de
> ciudadanos con consentimiento y gestión de usuarios. (Fase 0: monorepo, Docker, PostGIS, Prisma
> y seed.)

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

Se puede iniciar sesión con el correo **o** el DNI. Los ciudadanos entran a `/app` y el personal
a `/panel`; solo ADMIN ve `/panel/usuarios`.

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
│       ├── src/
│       │   ├── config/       # validación de variables de entorno (Zod)
│       │   ├── prisma/       # PrismaService global
│       │   ├── common/       # guards JWT y roles, decoradores, paginación
│       │   ├── audit/        # registro de auditoría (quién, qué, cuándo)
│       │   ├── auth/         # registro, login, refresh, logout, me
│       │   ├── users/        # gestión de usuarios (ADMIN)
│       │   ├── sectors/      # listado público de sectores
│       │   └── health/       # /api/health
│       └── test/             # utilidades de prueba (mocks)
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

### Autenticación y roles

```
 Navegador                                   API
 ─────────                                   ───
 POST /auth/login ─────────────────────────▶ valida (bcrypt) ─┐
 ◀── { accessToken (JWT 15 min), user } ─────────────────────┤
 ◀── Set-Cookie: aquagest_rt (httpOnly, SameSite=Strict,     │
                 Path=/api/auth, 7 días) ─────────────────────┘
 GET /users  Authorization: Bearer <JWT> ──▶ JwtAuthGuard → RolesGuard → controlador
 ◀── 401 (JWT vencido)
 POST /auth/refresh  (cookie) ─────────────▶ rota: revoca el token y emite otro
 ◀── { accessToken nuevo } + cookie nueva  → la web repite la petición original
```

- **Access token** (JWT HS256, 15 min) guardado **solo en memoria** en la web: un XSS no puede
  leerlo del almacenamiento y desaparece al cerrar la pestaña.
- **Refresh token opaco** (48 bytes aleatorios) en cookie `httpOnly` + `SameSite=Strict`. En la BD
  se guarda solo su **hash SHA-256** (tabla `refresh_tokens`).
- **Rotación con detección de robo:** cada refresh revoca el token usado. Si alguien presenta un
  token ya rotado, se revocan **todas** las sesiones del usuario. Hay un margen de 30 s para que
  dos pestañas que refrescan a la vez no expulsen al usuario.
- **Protegido por defecto:** `JwtAuthGuard` y `RolesGuard` son globales. Las rutas abiertas se
  marcan con `@Public()` y las restringidas con `@Roles('ADMIN', …)`.
- **Desactivar o cambiar de rol** a un usuario cierra sus sesiones; el nuevo rol aplica al volver
  a entrar. Un ADMIN no puede desactivarse ni quitarse el rol a sí mismo.
- **Límites de peticiones:** login 10/min y registro 5/min por IP (refresh 30/min). El login no
  revela si la cuenta existe: siempre ejecuta bcrypt y responde el mismo mensaje.
- **Auditoría:** registro, login, login fallido, alta y cambios de usuarios quedan en
  `auditoria` con antes/después, IP y navegador (nunca contraseñas ni hashes).
- **i18n:** todos los textos de la web salen de `apps/web/src/i18n/locales/es.ts`. Los archivos
  `qu.ts` (quechua) y `ay.ts` (aimara) ya existen y usan el español donde falte la traducción.

### Modelo de datos

| Entidad                 | Propósito                                                           |
| ----------------------- | ------------------------------------------------------------------- |
| `Rol`, `Usuario`        | Identidad, rol y consentimiento de datos personales                 |
| `Suministro`            | Número de suministro del recibo, titular y sector                   |
| `Sector`                | Barrio/zona con polígono (GeoJSON + geometría PostGIS)              |
| `HorarioAbastecimiento` | Turnos de agua por día de la semana                                 |
| `CorteProgramado`       | Cortes con control de aviso de 48 h (`notifiedAt`)                  |
| `Incidencia`            | Reporte ciudadano con punto geográfico, cuadrilla y estado          |
| `FotoIncidencia`        | Hasta 3 fotos por incidencia (clave en el almacenamiento)           |
| `Reclamo`               | Reclamo formal con código, plazo (`dueDate`) y respuesta            |
| `HistorialEstado`       | Línea de tiempo de reclamos e incidencias (+ comentarios internos)  |
| `Cuadrilla`             | Equipos de campo                                                    |
| `LecturaMedidor`        | Lecturas con foto y resultado del análisis de consumo anómalo       |
| `Notificacion`          | Avisos por Web Push / WhatsApp (simulado) / in-app                  |
| `Auditoria`             | Quién cambió qué y cuándo (antes/después en JSON)                   |
| `RefreshToken`          | Sesiones: hash del refresh token, expiración, revocación y rotación |

Estados de incidencia (propuestos): `REPORTADA → EN_REVISION → ASIGNADA → EN_ATENCION →
RESUELTA / DESCARTADA`.

---

## Variables de entorno

Todas están documentadas en [`.env.example`](.env.example). Para cambiarlas:

```bash
cp .env.example .env   # edita y vuelve a ejecutar docker compose up
```

Las más importantes: credenciales de PostgreSQL y MinIO, `CORS_ORIGINS`, límites de peticiones
(`THROTTLE_*`), autenticación (`JWT_ACCESS_SECRET` de 32+ caracteres, `JWT_ACCESS_TTL_SECONDS`,
`REFRESH_TOKEN_TTL_DAYS`, `COOKIE_SECURE`, `CONSENT_VERSION`) y reglas de negocio (`CLAIM_RESPONSE_BUSINESS_DAYS=15`,
`ANOMALY_THRESHOLD_PERCENT=40`, `OUTAGE_NOTICE_HOURS=48`). La API valida las variables al
arrancar y no inicia si alguna es inválida.

> **Producción:** usa un `JWT_ACCESS_SECRET` propio y aleatorio, sirve todo por HTTPS y pon
> `COOKIE_SECURE=true`. Los valores por defecto de `docker-compose.yml` son solo para desarrollo.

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

## Cómo probar la Fase 1

**En el navegador** (http://localhost:8080):

1. **Registro:** "Crear cuenta". Envía el formulario vacío: cada campo muestra su error. Llénalo,
   elige un sector, marca la política de privacidad y envía: entras a `/app` con tu sector.
2. **Sesión persistente:** recarga la página: sigues dentro (la cookie renueva el access token).
3. **Rutas por rol:** como ciudadano, abre `/panel`: vuelves a `/app`.
4. **Panel:** cierra sesión y entra con `admin@aquagest.local` (o el DNI `70000001`). En
   **Usuarios** busca, filtra por rol, crea un operador, cambia roles y desactiva cuentas.
5. **Desactivación:** desactiva al ciudadano que creaste e intenta entrar con él: verás
   "Tu cuenta está desactivada".

**Con la API** (Swagger en http://localhost:3000/api/docs o `curl`):

```bash
# Login: guarda la cookie de refresh en cookies.txt
curl -c cookies.txt -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"identifier":"admin@aquagest.local","password":"AquaGest#2026"}'

# Usa el accessToken de la respuesta
curl http://localhost:8080/api/users -H "Authorization: Bearer <accessToken>"

# Renueva la sesión con la cookie (devuelve un token nuevo y rota la cookie)
curl -b cookies.txt -c cookies.txt -X POST http://localhost:8080/api/auth/refresh
```

Comprueba también: un ciudadano recibe **403** en `/api/users`; sin token, **401**; tras el
cierre de sesión, `/auth/refresh` responde **401**. La auditoría queda en la tabla `auditoria`:

```bash
docker compose exec db psql -U aquagest -d aquagest -c \
  "SELECT action, entity, ip, created_at FROM auditoria ORDER BY created_at DESC LIMIT 10;"
```

## Hoja de ruta

| Fase | Contenido                                                | Estado |
| ---- | -------------------------------------------------------- | ------ |
| 0    | Monorepo, Docker, BD, Prisma, seed de Juliaca            | ✅     |
| 1    | Autenticación JWT (access + refresh) y roles             | ✅     |
| 2    | Sectores, horarios, cortes programados y notificaciones  |        |
| 3    | Incidencias con fotos, GPS y mapa                        |        |
| 4    | Reclamos con código, línea de tiempo y control de plazos |        |
| 5    | Lectura de medidor y consumo anómalo                     |        |
| 6    | Dashboard, exportación CSV y auditoría                   |        |
| 7    | PWA offline, pruebas, documentación y guía de despliegue |        |
