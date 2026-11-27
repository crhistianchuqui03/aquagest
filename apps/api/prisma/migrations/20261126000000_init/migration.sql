-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "postgis";

-- CreateEnum
CREATE TYPE "RoleName" AS ENUM ('CIUDADANO', 'OPERADOR', 'SUPERVISOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "IncidentType" AS ENUM ('FUGA', 'DESAGUE_COLAPSADO', 'AGUA_TURBIA', 'SIN_AGUA', 'BAJA_PRESION', 'OTRO');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('REPORTADA', 'EN_REVISION', 'ASIGNADA', 'EN_ATENCION', 'RESUELTA', 'DESCARTADA');

-- CreateEnum
CREATE TYPE "ClaimCategory" AS ENUM ('FACTURACION', 'CALIDAD_SERVICIO', 'ATENCION');

-- CreateEnum
CREATE TYPE "ClaimStatus" AS ENUM ('RECIBIDO', 'EN_REVISION', 'EN_ATENCION', 'RESUELTO', 'RECHAZADO');

-- CreateEnum
CREATE TYPE "OutageStatus" AS ENUM ('PROGRAMADO', 'EN_CURSO', 'FINALIZADO', 'CANCELADO');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('WEB_PUSH', 'WHATSAPP', 'IN_APP');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('PENDIENTE', 'ENVIADA', 'FALLIDA', 'LEIDA');

-- CreateEnum
CREATE TYPE "StatusEntity" AS ENUM ('RECLAMO', 'INCIDENCIA');

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" "RoleName" NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL,
    "dni" VARCHAR(8) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(15) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "consent_accepted_at" TIMESTAMP(3),
    "consent_version" VARCHAR(20),
    "role_id" UUID NOT NULL,
    "sector_id" UUID,
    "last_login_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sectores" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "boundary_geojson" JSONB,
    "geom" geometry(MultiPolygon, 4326),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sectores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "horarios_abastecimiento" (
    "id" UUID NOT NULL,
    "sector_id" UUID NOT NULL,
    "day_of_week" SMALLINT NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "horarios_abastecimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cortes_programados" (
    "id" UUID NOT NULL,
    "sector_id" UUID NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "ends_at" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "OutageStatus" NOT NULL DEFAULT 'PROGRAMADO',
    "notified_at" TIMESTAMP(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cortes_programados_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suministros" (
    "id" UUID NOT NULL,
    "number" VARCHAR(20) NOT NULL,
    "address" TEXT,
    "owner_id" UUID,
    "sector_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suministros_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuadrillas" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "leader_name" VARCHAR(150),
    "phone" VARCHAR(15),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cuadrillas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidencias" (
    "id" UUID NOT NULL,
    "type" "IncidentType" NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'REPORTADA',
    "description" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "location" geometry(Point, 4326),
    "address" TEXT,
    "reporter_id" UUID,
    "sector_id" UUID,
    "crew_id" UUID,
    "client_id" VARCHAR(64),
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "incidencias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fotos_incidencia" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fotos_incidencia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reclamos" (
    "id" UUID NOT NULL,
    "sequence" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "category" "ClaimCategory" NOT NULL,
    "status" "ClaimStatus" NOT NULL DEFAULT 'RECIBIDO',
    "subject" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "supply_id" UUID,
    "sector_id" UUID,
    "assigned_to_id" UUID,
    "due_date" TIMESTAMP(3) NOT NULL,
    "response" TEXT,
    "responded_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reclamos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "historial_estados" (
    "id" UUID NOT NULL,
    "entity_type" "StatusEntity" NOT NULL,
    "claim_id" UUID,
    "incident_id" UUID,
    "from_status" VARCHAR(30),
    "to_status" VARCHAR(30) NOT NULL,
    "comment" TEXT,
    "is_internal" BOOLEAN NOT NULL DEFAULT false,
    "changed_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_estados_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecturas_medidor" (
    "id" UUID NOT NULL,
    "supply_id" UUID NOT NULL,
    "user_id" UUID,
    "value" DECIMAL(12,3) NOT NULL,
    "reading_date" DATE NOT NULL,
    "photo_key" TEXT,
    "consumption" DECIMAL(12,3),
    "average_consumption" DECIMAL(12,3),
    "deviation_percent" DECIMAL(7,2),
    "is_anomalous" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lecturas_medidor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificaciones" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationStatus" NOT NULL DEFAULT 'PENDIENTE',
    "title" VARCHAR(150) NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "outage_id" UUID,
    "error" TEXT,
    "sent_at" TIMESTAMP(3),
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(50) NOT NULL,
    "entity" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(64),
    "before" JSONB,
    "after" JSONB,
    "ip" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_dni_key" ON "usuarios"("dni");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE INDEX "usuarios_role_id_idx" ON "usuarios"("role_id");

-- CreateIndex
CREATE INDEX "usuarios_sector_id_idx" ON "usuarios"("sector_id");

-- CreateIndex
CREATE UNIQUE INDEX "sectores_code_key" ON "sectores"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sectores_name_key" ON "sectores"("name");

-- CreateIndex
CREATE INDEX "sectores_geom_idx" ON "sectores" USING GIST ("geom");

-- CreateIndex
CREATE INDEX "horarios_abastecimiento_sector_id_day_of_week_idx" ON "horarios_abastecimiento"("sector_id", "day_of_week");

-- CreateIndex
CREATE UNIQUE INDEX "horarios_abastecimiento_sector_id_day_of_week_start_time_key" ON "horarios_abastecimiento"("sector_id", "day_of_week", "start_time");

-- CreateIndex
CREATE INDEX "cortes_programados_sector_id_starts_at_idx" ON "cortes_programados"("sector_id", "starts_at");

-- CreateIndex
CREATE INDEX "cortes_programados_status_starts_at_idx" ON "cortes_programados"("status", "starts_at");

-- CreateIndex
CREATE UNIQUE INDEX "suministros_number_key" ON "suministros"("number");

-- CreateIndex
CREATE INDEX "suministros_owner_id_idx" ON "suministros"("owner_id");

-- CreateIndex
CREATE INDEX "suministros_sector_id_idx" ON "suministros"("sector_id");

-- CreateIndex
CREATE UNIQUE INDEX "cuadrillas_name_key" ON "cuadrillas"("name");

-- CreateIndex
CREATE UNIQUE INDEX "incidencias_client_id_key" ON "incidencias"("client_id");

-- CreateIndex
CREATE INDEX "incidencias_location_idx" ON "incidencias" USING GIST ("location");

-- CreateIndex
CREATE INDEX "incidencias_status_type_idx" ON "incidencias"("status", "type");

-- CreateIndex
CREATE INDEX "incidencias_sector_id_status_idx" ON "incidencias"("sector_id", "status");

-- CreateIndex
CREATE INDEX "incidencias_crew_id_idx" ON "incidencias"("crew_id");

-- CreateIndex
CREATE INDEX "incidencias_reporter_id_idx" ON "incidencias"("reporter_id");

-- CreateIndex
CREATE INDEX "incidencias_created_at_idx" ON "incidencias"("created_at");

-- CreateIndex
CREATE INDEX "fotos_incidencia_incident_id_idx" ON "fotos_incidencia"("incident_id");

-- CreateIndex
CREATE UNIQUE INDEX "reclamos_sequence_key" ON "reclamos"("sequence");

-- CreateIndex
CREATE UNIQUE INDEX "reclamos_code_key" ON "reclamos"("code");

-- CreateIndex
CREATE INDEX "reclamos_owner_id_created_at_idx" ON "reclamos"("owner_id", "created_at");

-- CreateIndex
CREATE INDEX "reclamos_status_due_date_idx" ON "reclamos"("status", "due_date");

-- CreateIndex
CREATE INDEX "reclamos_assigned_to_id_idx" ON "reclamos"("assigned_to_id");

-- CreateIndex
CREATE INDEX "reclamos_sector_id_idx" ON "reclamos"("sector_id");

-- CreateIndex
CREATE INDEX "historial_estados_claim_id_created_at_idx" ON "historial_estados"("claim_id", "created_at");

-- CreateIndex
CREATE INDEX "historial_estados_incident_id_created_at_idx" ON "historial_estados"("incident_id", "created_at");

-- CreateIndex
CREATE INDEX "lecturas_medidor_supply_id_reading_date_idx" ON "lecturas_medidor"("supply_id", "reading_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "lecturas_medidor_supply_id_reading_date_key" ON "lecturas_medidor"("supply_id", "reading_date");

-- CreateIndex
CREATE INDEX "notificaciones_user_id_created_at_idx" ON "notificaciones"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notificaciones_status_idx" ON "notificaciones"("status");

-- CreateIndex
CREATE UNIQUE INDEX "notificaciones_outage_id_user_id_channel_key" ON "notificaciones"("outage_id", "user_id", "channel");

-- CreateIndex
CREATE INDEX "auditoria_entity_entity_id_idx" ON "auditoria"("entity", "entity_id");

-- CreateIndex
CREATE INDEX "auditoria_user_id_created_at_idx" ON "auditoria"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "auditoria_created_at_idx" ON "auditoria"("created_at");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horarios_abastecimiento" ADD CONSTRAINT "horarios_abastecimiento_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cortes_programados" ADD CONSTRAINT "cortes_programados_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cortes_programados" ADD CONSTRAINT "cortes_programados_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suministros" ADD CONSTRAINT "suministros_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suministros" ADD CONSTRAINT "suministros_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidencias" ADD CONSTRAINT "incidencias_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidencias" ADD CONSTRAINT "incidencias_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidencias" ADD CONSTRAINT "incidencias_crew_id_fkey" FOREIGN KEY ("crew_id") REFERENCES "cuadrillas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos_incidencia" ADD CONSTRAINT "fotos_incidencia_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamos" ADD CONSTRAINT "reclamos_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamos" ADD CONSTRAINT "reclamos_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamos" ADD CONSTRAINT "reclamos_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "suministros"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reclamos" ADD CONSTRAINT "reclamos_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "sectores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historial_estados" ADD CONSTRAINT "historial_estados_claim_id_fkey" FOREIGN KEY ("claim_id") REFERENCES "reclamos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historial_estados" ADD CONSTRAINT "historial_estados_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidencias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historial_estados" ADD CONSTRAINT "historial_estados_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_medidor" ADD CONSTRAINT "lecturas_medidor_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "suministros"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_medidor" ADD CONSTRAINT "lecturas_medidor_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificaciones" ADD CONSTRAINT "notificaciones_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificaciones" ADD CONSTRAINT "notificaciones_outage_id_fkey" FOREIGN KEY ("outage_id") REFERENCES "cortes_programados"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- =====================================================================
-- Lógica geográfica y restricciones que Prisma no puede expresar.
-- Se añade al final de la migración inicial.
-- =====================================================================

-- Sector: deriva la geometría MultiPolygon desde el GeoJSON editable.
CREATE OR REPLACE FUNCTION sectores_sync_geom() RETURNS trigger AS $$
BEGIN
  IF NEW.boundary_geojson IS NULL THEN
    NEW.geom := NULL;
  ELSE
    NEW.geom := ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(NEW.boundary_geojson::text), 4326));
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sectores_sync_geom
BEFORE INSERT OR UPDATE OF boundary_geojson ON sectores
FOR EACH ROW EXECUTE FUNCTION sectores_sync_geom();

-- Incidencia: deriva el punto desde lat/lng y, si falta, asigna el sector
-- que contiene el punto.
CREATE OR REPLACE FUNCTION incidencias_sync_location() RETURNS trigger AS $$
BEGIN
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
  IF NEW.sector_id IS NULL THEN
    SELECT s.id INTO NEW.sector_id
    FROM sectores s
    WHERE s.geom IS NOT NULL AND ST_Contains(s.geom, NEW.location)
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_incidencias_sync_location
BEFORE INSERT OR UPDATE OF latitude, longitude, sector_id ON incidencias
FOR EACH ROW EXECUTE FUNCTION incidencias_sync_location();

-- Restricciones de integridad.
ALTER TABLE incidencias
  ADD CONSTRAINT chk_incidencias_lat CHECK (latitude BETWEEN -90 AND 90),
  ADD CONSTRAINT chk_incidencias_lng CHECK (longitude BETWEEN -180 AND 180);

ALTER TABLE horarios_abastecimiento
  ADD CONSTRAINT chk_horarios_dia CHECK (day_of_week BETWEEN 1 AND 7),
  ADD CONSTRAINT chk_horarios_formato CHECK (
    start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  );

ALTER TABLE cortes_programados
  ADD CONSTRAINT chk_cortes_rango CHECK (ends_at > starts_at);

ALTER TABLE historial_estados
  ADD CONSTRAINT chk_historial_un_destino CHECK (
    (entity_type = 'RECLAMO' AND claim_id IS NOT NULL AND incident_id IS NULL) OR
    (entity_type = 'INCIDENCIA' AND incident_id IS NOT NULL AND claim_id IS NULL)
  );

ALTER TABLE fotos_incidencia
  ADD CONSTRAINT chk_fotos_tamano CHECK (size_bytes > 0 AND size_bytes <= 5242880);
