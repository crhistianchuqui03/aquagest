# AquaGest

Plataforma de gestión del servicio de agua para la **EPS SEDA Juliaca** (Juliaca, Puno, Perú).
PWA con dos frentes: **App Ciudadana** (móvil primero) y **Panel de Operaciones** (escritorio).

> Estado: **Fase 6** completada — dashboard con indicadores y mapa de calor por sector,
> exportación a CSV y consulta de auditoría. Fases anteriores: consumo anómalo (5); reclamos con
> plazos (4); incidencias (3); sectores, horarios, cortes y avisos (2); autenticación y roles (1);
> base (0).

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
a `/panel`; solo ADMIN ve `/panel/usuarios` y `/panel/auditoria`.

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
│       │   ├── sectors/      # sectores, polígonos, horarios y ubicación por GPS
│       │   ├── outages/      # cortes programados, reglas Sunass y tarea periódica
│       │   ├── notifications/# bandeja, Web Push y adaptadores de canal (WhatsApp simulado)
│       │   ├── settings/     # configuración persistente (claves VAPID)
│       │   ├── storage/      # fotos: driver local o S3/MinIO, validación y limpieza de EXIF
│       │   ├── incidents/    # incidencias, estados, cuadrillas y comentarios internos
│       │   ├── claims/       # reclamos, plazos, respuesta formal y suministros del ciudadano
│       │   ├── readings/     # lecturas del medidor con foto y consumo anómalo
│       │   ├── reports/      # dashboard, exportación CSV y consulta de auditoría
│       │   └── health/       # /api/health
│       └── test/             # utilidades de prueba (mocks)
├── packages/shared/      # enums, constantes de negocio y tipos compartidos
├── docker-compose.yml
└── .env.example
```

Cada dominio (auth, sectores, cortes, incidencias, reclamos, lecturas, notificaciones,
auditoría) es un módulo NestJS propio con controlador → servicio → Prisma.

### Cortes programados y avisos

```
 Supervisor crea corte ──▶ valida 48 h (Sunass) ──▶ guarda + auditoría ──▶ responde 201
                                                         │
                                           (segundo plano)▼
              usuarios del sector (viven allí o tienen un suministro allí)
                                                         │
              ┌──────────────────────┬───────────────────┴──────────────┐
              ▼                      ▼                                  ▼
        Bandeja in-app          Web Push (VAPID)                WhatsApp (simulado)
        (siempre)               si activó avisos                 si WHATSAPP_ENABLED
                                                         │
                                     marca notifiedAt en el corte
 Tarea de cada minuto: PROGRAMADO → EN_CURSO → FINALIZADO y reintenta avisos pendientes
```

- **Regla de Sunass:** un corte programado debe empezar al menos `OUTAGE_NOTICE_HOURS` (48)
  después de crearse. Los imprevistos se marcan como **emergencia**: se aceptan sin anticipación,
  quedan registrados como tales y se avisan al instante.
- **Reprogramar** un corte vuelve a avisar ("Corte reprogramado"); **cancelar** avisa solo a quienes
  ya habían recibido el anuncio. Un corte en curso solo admite cambiar la hora de fin.
- **Sin avisos duplicados:** cada aviso tiene una clave (`outage:<id>:<inicio>-<fin>` o
  `:cancelled`) única por usuario y canal. Antes de enviar por un canal externo se "reserva" la
  fila; si el envío se reintenta o corre en dos instancias, nadie recibe el mismo aviso dos veces.
- **Canales como adaptadores** (`notifications/channels`): para integrar WhatsApp Business real
  basta con reemplazar `WhatsAppChannel.send` por la llamada a la API de Meta.
- **Web Push sin pasos manuales:** si `VAPID_*` está vacío, la API genera las claves al primer
  arranque y las guarda en `system_settings`. Las suscripciones vencidas (404/410) se borran solas.
  Al cerrar sesión, el dispositivo deja de recibir los avisos de esa cuenta (celulares compartidos).
- **Hora local:** todo se muestra en hora de Lima (UTC−5 fijo, sin horario de verano) con
  utilidades compartidas en `@aquagest/shared`, así el resultado no depende del reloj del equipo.
- **Polígonos validados en la BD:** forma GeoJSON, coordenadas dentro del Perú (detecta
  `[lat, lng]` invertidos), `ST_IsValid` (bordes que se cruzan) y sin superposición con otros
  sectores (más de 100 m²).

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

### Incidencias y fotos

```
 Ciudadano: tipo → ubicación (GPS o toque en el mapa) + hasta 3 fotos → descripción
       │  multipart POST /api/incidents (+ clientId del dispositivo)
       ▼
 API: valida cada foto por sus bytes (JPEG/PNG/WebP, ≤ 5 MB) → sharp: gira, reduce a 1600 px,
      reescribe como JPEG SIN EXIF → sube a MinIO → guarda reporte + fotos + historial (una
      transacción; si falla, borra las fotos subidas) → trigger PostGIS asigna el sector
       │
 Panel: REPORTADA → EN_REVISION → ASIGNADA (cuadrilla) → EN_ATENCION → RESUELTA / DESCARTADA
        cada cambio: historial + auditoría + aviso al ciudadano (app y push)
```

- **Privacidad de las fotos:** las ve solo quien reportó y el personal (`GET
/incidents/:id/photos/:photoId` con sesión; otro ciudadano recibe 404). Se borran los metadatos
  EXIF porque pueden traer la ubicación exacta de la casa y el modelo del celular.
- **Mapa público** (`GET /incidents/map`, sin sesión): solo tipo, estado, sector y ubicación
  redondeada a ~11 m; nunca fotos, descripción ni datos personales. Últimos 90 días, máx. 500.
- **Reglas de estado** compartidas por API y web (`INCIDENT_TRANSITIONS`): no se puede resolver sin
  pasar por atención, asignar exige cuadrilla, descartar exige un motivo (el ciudadano lo ve) y
  las cerradas solo se reabren a revisión.
- **Roles:** cualquier usuario reporta; el personal cambia estados y comenta; solo SUPERVISOR y
  ADMIN asignan cuadrillas y gestionan `/panel/cuadrillas`.
- **Comentarios internos:** entradas del historial con `isInternal`; el ciudadano nunca las recibe.
- **Reenvíos sin duplicados:** `clientId` (único) identifica el borrador del celular; repetir el
  envío devuelve el mismo reporte (`200`) en vez de crear otro. Lo usará la PWA offline (Fase 7).
- **Almacenamiento intercambiable:** `STORAGE_DRIVER=s3` (MinIO/AWS S3) o `local` (disco); el resto
  del código solo usa la interfaz `StorageDriver`.

### Reclamos y plazos

```
 Ciudadano: categoría + suministro + asunto + detalle + hasta 2 fotos del recibo
       │  POST /api/claims → código AQG-AAAA-NNNNNN (correlativo de la BD) + fecha límite
       ▼
 RECIBIDO ──▶ EN_REVISION ──▶ EN_ATENCION ──┐
     └─────────────┴──────────────┴────────▶ RESUELTO / RECHAZADO (solo con respuesta formal)
 Supervisión asigna un responsable · cada paso queda en el historial, la auditoría y avisa al ciudadano
```

- **Plazo en días hábiles** (`CLAIM_RESPONSE_BUSINESS_DAYS`, 15 por defecto): el día de
  presentación no cuenta; vence al final del día N en hora de Lima. No cuentan sábados, domingos
  ni feriados nacionales 2026-2027 (`PERU_HOLIDAYS` en `@aquagest/shared`). Los feriados regionales
  se agregan con `CLAIM_EXTRA_HOLIDAYS=2026-11-04,…`. **SEDA debe revisar la lista cada año.**
- **Vencidos:** un reclamo en trámite con la fecha pasada se marca como vencido y muestra los días
  hábiles de retraso (si vence un viernes, el sábado ya cuenta como −1). El panel tiene la pestaña
  "Vencidos" y ordena por plazo.
- **Respuesta formal:** cerrar exige un texto de 20+ caracteres que el ciudadano recibe tal cual;
  un reclamo cerrado no se reabre (un problema nuevo es un reclamo nuevo). La auditoría guarda si
  se respondió dentro del plazo (`onTime`).
- **Privacidad:** el ciudadano solo ve sus reclamos (404 para los demás), sin notas internas ni el
  nombre del responsable; el personal ve los datos de contacto para comunicarse.
- **Suministros:** `GET/POST /supplies/mine` permite agregar el número del recibo; uno ya asociado
  a otra cuenta no se puede tomar.

### Lecturas y consumo anómalo

```
 Ciudadano: lectura acumulada (m³) + foto del medidor + fecha (hoy o antes)
       │  POST /api/supplies/:id/readings
       ▼
 consumo del periodo = lectura − lectura anterior → equivalente a 30 días
 promedio = últimos 6 periodos (mínimo 2) → anómalo si supera el promedio en +40 %
```

- **Un solo cálculo:** `analyzeReading` vive en `@aquagest/shared`; la API lo usa al guardar y la
  web lo usa para la vista previa mientras el ciudadano escribe, así los números siempre coinciden.
- **Normalizado a 30 días:** las lecturas no siempre se toman el mismo día; comparar el equivalente
  mensual evita falsos anómalos por periodos más largos.
- **Umbral configurable:** `ANOMALY_THRESHOLD_PERCENT` (40 por defecto). Con menos de 2 periodos
  previos no se califica (aparece "historial insuficiente").
- **Rechazos:** una lectura menor que la anterior (posible error de digitación o cambio de
  medidor, que se atiende por reclamo), una fecha futura, repetida o anterior a la última lectura,
  o sin foto.
- **Foto obligatoria** como evidencia (mismo tratamiento que las incidencias: máx. 5 MB, se
  reduce y se quita el EXIF). Solo la ven el titular y el personal.
- **Panel "Consumo anómalo":** lista para personal, filtrable por sector y ordenada por desviación,
  para revisar posibles fugas o errores de facturación. Cada lectura queda en la auditoría
  (`REGISTRAR_LECTURA`).
- **Limitación conocida:** una lectura anómala entra al promedio de los periodos siguientes (así
  un cambio permanente de hábitos deja de marcarse con el tiempo).

### Dashboard, reportes y auditoría

- **Indicadores** (`GET /api/dashboard?from&to`, todo el personal): lo _abierto_ y lo _vencido_
  es la situación de hoy; reportes, resoluciones, respuestas y lecturas anómalas se cuentan en el
  periodo (7, 30 o 90 días en hora de Lima). Se refresca solo cada minuto.
  - **Tiempo de atención de incidencias:** promedio entre el reporte y la resolución de las
    resueltas en el periodo. **Respuesta a reclamos:** promedio entre la presentación y la
    respuesta formal, y % respondido dentro del plazo. Se calculan en SQL (`avg(extract(epoch …))`).
- **Mapa de calor por sector:** coropletas (cada polígono pintado según sus incidencias del
  periodo) en vez de un mapa de calor de puntos: responde "¿qué sector está peor?" y no requiere
  plugins extra. Escala de un solo tono (naranja claro → oscuro) en hasta 5 tramos, con leyenda y
  una **tabla por sector** como alternativa accesible.
- **CSV** (`GET /api/exports/:tipo?from&to`, SUPERVISOR y ADMIN): `incidencias`, `reclamos`,
  `lecturas-anomalas` y `auditoria` (solo ADMIN). UTF-8 con BOM (Excel muestra bien las tildes),
  separador coma, fechas en hora de Lima, máximo 10 000 filas (la cabecera `X-Export-Truncated`
  avisa si se recortó). Las celdas que empiezan con `= + - @` se neutralizan (**inyección de
  fórmulas**). Por la Ley 29733 los reportes operativos no incluyen DNI, teléfonos ni correos, y
  **cada descarga queda auditada** (`EXPORTAR`).
- **Auditoría** (`GET /api/audit`, solo ADMIN): registros de solo lectura filtrables por fecha,
  entidad, acción, persona (nombre o correo) e id del registro; el panel muestra los campos que
  cambiaron (antes → después). Incluye IP y navegador; las contraseñas y hashes nunca se guardan.

### Modelo de datos

| Entidad                 | Propósito                                                           |
| ----------------------- | ------------------------------------------------------------------- |
| `Rol`, `Usuario`        | Identidad, rol y consentimiento de datos personales                 |
| `Suministro`            | Número de suministro del recibo, titular y sector                   |
| `Sector`                | Barrio/zona con polígono (GeoJSON + geometría PostGIS)              |
| `HorarioAbastecimiento` | Turnos de agua por día de la semana                                 |
| `CorteProgramado`       | Cortes: emergencia, motivo de cancelación y aviso (`notifiedAt`)    |
| `Incidencia`            | Reporte con N.º visible, punto geográfico, cuadrilla y estado       |
| `FotoIncidencia`        | Hasta 3 fotos por incidencia (clave en el almacenamiento)           |
| `Reclamo`               | Reclamo formal con código, plazo (`dueDate`) y respuesta            |
| `AdjuntoReclamo`        | Fotos del recibo adjuntas a un reclamo (sin metadatos)              |
| `HistorialEstado`       | Línea de tiempo de reclamos e incidencias (+ comentarios internos)  |
| `Cuadrilla`             | Equipos de campo                                                    |
| `LecturaMedidor`        | Lecturas con foto y resultado del análisis de consumo anómalo       |
| `Notificacion`          | Avisos por Web Push / WhatsApp (simulado) / in-app                  |
| `Auditoria`             | Quién cambió qué y cuándo (antes/después en JSON)                   |
| `RefreshToken`          | Sesiones: hash del refresh token, expiración, revocación y rotación |
| `PushSubscription`      | Dispositivos suscritos a Web Push (varios por usuario)              |
| `SystemSetting`         | Configuración persistente clave → JSON (claves VAPID)               |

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

## Cómo probar la Fase 2

**App ciudadana** (en el celular o con la vista móvil del navegador), con
`ciudadano@aquagest.local` (vive en Taparachi):

1. **Inicio:** la tarjeta "Agua hoy" dice si hay agua ahora, cuándo llega o el próximo turno; si
   hay un corte próximo aparece un aviso. "Cambiar sector" permite elegirlo de la lista o con
   "Usar mi ubicación" (GPS → `/sectors/locate`).
2. **Horarios:** horario semanal de cualquier sector, con el día de hoy resaltado.
3. **Cortes:** cortes de tu sector o de todos, y el mapa con los sectores afectados en rojo.
4. **Avisos:** bandeja con los avisos de cortes (el número en rojo de la barra inferior son los
   no leídos). "Activar avisos" pide permiso y registra el celular para Web Push.

**Panel** con `supervisor@aquagest.local` (o `admin@…`):

1. **Cortes → Programar corte:** con menos de 48 h de anticipación se rechaza (Sunass); marcando
   "emergencia" se acepta. Al crear, reprogramar o cancelar, el ciudadano recibe el aviso al
   instante. "Avisos" muestra cuántos usuarios se avisaron por canal.
2. **Sectores → Editar** (ADMIN): mueve el polígono haciendo clic en el mapa o pegando GeoJSON. Un
   polígono que se superpone con otro sector, que se cruza consigo mismo o con `[lat, lng]`
   invertidos se rechaza con un mensaje claro.
3. **Horario semanal** (ADMIN o SUPERVISOR): agrega turnos, "Copiar el lunes a todos los días" y
   guarda; los turnos superpuestos se rechazan.

**Probar Web Push de verdad:** abre http://localhost:8080 en **Chrome** (o en un celular
apuntando a la IP de tu PC por HTTPS), entra como ciudadano, ve a **Avisos → Activar avisos** y
luego **Enviar aviso de prueba**: llega como notificación del sistema aunque cierres la pestaña.
Programa después un corte en Taparachi desde el panel y llegará igual.

**WhatsApp simulado:** con `WHATSAPP_ENABLED=true` en `.env`, `docker compose up -d` y crea un
corte; en `docker compose logs api` verás `[WhatsAppSimulado] → +51 951***04: Corte de agua…`.

**Con la API:**

```bash
# Sector que contiene un punto (Plaza de Armas → Centro)
curl "http://localhost:8080/api/sectors/locate?lat=-15.4935&lng=-70.1345"

# Cortes próximos (público)
curl "http://localhost:8080/api/outages?upcoming=true"
```

## Cómo probar la Fase 3

**App ciudadana** (vista móvil), con `ciudadano@aquagest.local`:

1. **Reportar** (barra inferior): elige el tipo, toca **Usar mi ubicación** o toca el mapa (verás
   el sector detectado), agrega hasta 3 fotos y una referencia, describe el problema y envía. Recibes
   el **N.º de reporte**.
2. **Inicio → Mis reportes:** estado, fotos y seguimiento de cada reporte. Cada cambio que haga
   SEDA llega como aviso a **Avisos** (y como notificación push si la activaste).
3. **Inicio → Mapa de incidencias:** reportes abiertos o resueltos, con filtro por tipo.

**Panel** con `supervisor@aquagest.local`:

1. **Incidencias:** filtra por estado, tipo o sector, o busca por N.º o dirección. Al elegir una
   ves fotos, mapa, quién reportó y el historial.
2. Asigna una **cuadrilla** (pasa a "Asignada"), cambia el estado (solo se ofrecen los cambios
   permitidos), agrega **comentarios internos** y resuelve. El ciudadano recibe un aviso por cada
   cambio, nunca los comentarios internos.
3. **Cuadrillas:** crea, activa o desactiva cuadrillas y mira cuántas incidencias abiertas tiene
   cada una.

**Con la API:**

```bash
# Reportar con foto (TOKEN = accessToken del login)
curl -X POST http://localhost:8080/api/incidents -H "Authorization: Bearer $TOKEN" \
  -F type=FUGA -F "description=Fuga fuerte en la vereda" \
  -F latitude=-15.4935 -F longitude=-70.1345 -F "photos=@foto.jpg"

# Mapa público (sin sesión)
curl "http://localhost:8080/api/incidents/map?open=true"
```

Las fotos quedan en el bucket `aquagest-fotos` de MinIO (consola en http://localhost:9101).

## Cómo probar la Fase 4

**App ciudadana** (vista móvil), con `ciudadano@aquagest.local`:

1. **Reclamos → Nuevo reclamo:** elige la categoría, el suministro (o agrega uno), escribe asunto y
   detalle, adjunta fotos del recibo y envía. Verás el **código** (p. ej. `AQG-2026-000002`) y la
   fecha límite.
2. Abre el reclamo: recuadro del **plazo** ("Quedan 15 días hábiles"), línea de tiempo y, cuando
   SEDA responda, la **respuesta formal**. Cada cambio llega a **Avisos**.

**Panel** con `supervisor@aquagest.local` (y luego `operador@aquagest.local`):

1. **Reclamos:** pestañas En trámite, Vencidos, Asignados a mí, Cerrados y Todos; la tabla se
   ordena por plazo. Busca por código, asunto o DNI.
2. Elige un reclamo, asígnalo a **Rosa Huanca Ccama** (operadora). Entra como operadora: aparece
   en "Asignados a mí" y recibió un aviso.
3. Pásalo a **En revisión** con una nota, escribe la **respuesta formal** y pulsa **Resolver y
   notificar** (o Rechazar). El ciudadano recibe el aviso y ve la respuesta.

**Con la API:**

```bash
curl -X POST http://localhost:8080/api/claims -H "Authorization: Bearer $TOKEN" \
  -F category=FACTURACION -F "subject=Recibo elevado" \
  -F "description=El recibo llegó por el doble de lo habitual sin cambios." \
  -F "attachments=@recibo.jpg"

# Vencidos (personal)
curl "http://localhost:8080/api/claims?overdue=true" -H "Authorization: Bearer $TOKEN"
```

## Cómo probar la Fase 5

**App ciudadana** (vista móvil), con `ciudadano@aquagest.local` (suministro `10045872`, con 6
lecturas mensuales en el seed):

1. **Inicio → Mi consumo:** gráfico de barras del consumo mensual con la línea del promedio.
2. **Registrar lectura de hoy:** escribe la lectura (p. ej. `1325`), toma la foto del medidor y mira la
   **vista previa**: con un valor normal dice "dentro de lo habitual"; con uno alto (p. ej. `1340`)
   anticipa el porcentaje sobre tu promedio. Una lectura menor que la anterior se rechaza.
3. Envía: la lectura aparece en el historial (en rojo si es anómala) con su foto.

**Panel** con `operador@aquagest.local`: **Consumo anómalo** lista las lecturas anómalas con
suministro, titular y teléfono, sector, consumo vs. promedio, desviación y foto. Filtra por sector.

**Con la API:**

```bash
# Historial, periodos y promedio (titular o personal)
curl http://localhost:8080/api/supplies/$SUPPLY_ID/readings -H "Authorization: Bearer $TOKEN"

# Registrar lectura (solo el titular; foto obligatoria)
curl -X POST http://localhost:8080/api/supplies/$SUPPLY_ID/readings   -H "Authorization: Bearer $TOKEN" -F value=1325 -F "photo=@medidor.jpg"

# Consumo anómalo (personal), últimos 30 días
curl "http://localhost:8080/api/readings/anomalous?days=30" -H "Authorization: Bearer $TOKEN"
```

## Cómo probar la Fase 6

**Panel** con `supervisor@aquagest.local`:

1. **Inicio:** indicadores (incidencias abiertas y sin cuadrilla, reclamos en trámite y vencidos,
   tiempos promedio, lecturas anómalas), barras por estado y por tipo, y el **mapa de calor** por
   sector con su tabla. Cambia el periodo (7/30/90 días) y pasa el cursor sobre un sector.
2. **Exportar reportes (CSV):** elige las fechas y descarga incidencias, reclamos o lecturas
   anómalas; ábrelos en Excel o LibreOffice.
3. Con `operador@aquagest.local` el dashboard se ve, pero no aparece la exportación.

Con `admin@aquagest.local`: además puede descargar la auditoría y entrar a **Auditoría** en el
menú; filtra por acción `EXPORTAR` para ver las descargas que acabas de hacer, o por entidad
"Reclamo" y pulsa **Ver cambios**.

**Con la API:**

```bash
curl "http://localhost:8080/api/dashboard?from=2026-11-01&to=2026-11-30"   -H "Authorization: Bearer $TOKEN"

# CSV (supervisor/admin): guarda con el nombre que propone la API
curl -OJ "http://localhost:8080/api/exports/reclamos?from=2026-11-01&to=2026-11-30"   -H "Authorization: Bearer $TOKEN"

# Auditoría (admin)
curl "http://localhost:8080/api/audit?action=EXPORTAR&pageSize=5" -H "Authorization: Bearer $TOKEN"
```

## Hoja de ruta

| Fase | Contenido                                                | Estado |
| ---- | -------------------------------------------------------- | ------ |
| 0    | Monorepo, Docker, BD, Prisma, seed de Juliaca            | ✅     |
| 1    | Autenticación JWT (access + refresh) y roles             | ✅     |
| 2    | Sectores, horarios, cortes programados y notificaciones  | ✅     |
| 3    | Incidencias con fotos, GPS y mapa                        | ✅     |
| 4    | Reclamos con código, línea de tiempo y control de plazos | ✅     |
| 5    | Lectura de medidor y consumo anómalo                     | ✅     |
| 6    | Dashboard, exportación CSV y auditoría                   | ✅     |
| 7    | PWA offline, pruebas, documentación y guía de despliegue |        |
