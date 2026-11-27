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
