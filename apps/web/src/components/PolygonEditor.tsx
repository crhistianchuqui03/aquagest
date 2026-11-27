import { useEffect, useState } from 'react';
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Polygon,
  TileLayer,
  useMapEvents,
} from 'react-leaflet';
import {
  JULIACA_CENTER,
  type SectorBoundary,
  type SectorFeatureCollection,
} from '@aquagest/shared';
import { useT } from '../i18n';
import { Button } from './ui';

/** Vértice [lat, lng] (orden de Leaflet). */
export type Vertex = [number, number];

/** Primer anillo exterior del límite como vértices editables (sin el punto de cierre). */
export function boundaryToVertices(boundary: SectorBoundary | null): Vertex[] {
  if (!boundary) return [];
  const ring = boundary.type === 'Polygon' ? boundary.coordinates[0] : boundary.coordinates[0]?.[0];
  if (!ring) return [];
  return ring.slice(0, -1).map(([lng, lat]) => [lat, lng]);
}

/** Vértices → GeoJSON Polygon cerrado, con coordenadas [lng, lat] y 6 decimales (~10 cm). */
export function verticesToBoundary(vertices: Vertex[]): SectorBoundary | null {
  if (vertices.length < 3) return null;
  const round = (n: number) => Math.round(n * 1e6) / 1e6;
  const ring = vertices.map(([lat, lng]) => [round(lng), round(lat)]);
  return { type: 'Polygon', coordinates: [[...ring, ring[0]]] };
}

function ClickToAdd({ onAdd }: { onAdd: (v: Vertex) => void }) {
  useMapEvents({ click: (e) => onAdd([e.latlng.lat, e.latlng.lng]) });
  return null;
}

interface PolygonEditorProps {
  value: Vertex[];
  onChange: (vertices: Vertex[]) => void;
  /** Otros sectores, en gris, como referencia. */
  others?: SectorFeatureCollection;
  readOnly?: boolean;
}

export function PolygonEditor({ value, onChange, others, readOnly = false }: PolygonEditorProps) {
  const t = useT();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setText(JSON.stringify(verticesToBoundary(value) ?? '', null, 0));
  }, [value]);

  function applyGeojson() {
    try {
      const parsed = JSON.parse(text) as SectorBoundary & { geometry?: SectorBoundary };
      const geometry = parsed.geometry ?? parsed; // acepta también un Feature
      const vertices = boundaryToVertices(geometry);
      if (vertices.length < 3) throw new Error('pocos vértices');
      setError(null);
      onChange(vertices);
    } catch {
      setError(t('sectorsAdmin.invalidGeojson'));
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {!readOnly && <p className="text-base text-slate-700">{t('sectorsAdmin.boundaryHelp')}</p>}
      <div className="overflow-hidden rounded-xl border-2 border-slate-300">
        <MapContainer
          center={value[0] ?? [JULIACA_CENTER.lat, JULIACA_CENTER.lng]}
          zoom={14}
          style={{ height: 420, width: '100%', cursor: readOnly ? 'grab' : 'crosshair' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
          {others && (
            <GeoJSON
              key={others.features.length}
              data={others as GeoJSON.FeatureCollection}
              style={{ color: '#64748b', weight: 1, fillOpacity: 0.1 }}
              interactive={false}
            />
          )}
          {value.length >= 3 && (
            <Polygon
              positions={value}
              pathOptions={{ color: '#075985', weight: 3, fillOpacity: 0.3 }}
            />
          )}
          {value.map((v, i) => (
            <CircleMarker
              key={i}
              center={v}
              radius={5}
              pathOptions={{ color: '#0c2d48', fillOpacity: 1 }}
            />
          ))}
          {!readOnly && <ClickToAdd onAdd={(v) => onChange([...value, v])} />}
        </MapContainer>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold">{t('sectorsAdmin.vertices', { count: value.length })}</span>
        {!readOnly && (
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={value.length === 0}
              onClick={() => onChange(value.slice(0, -1))}
            >
              {t('sectorsAdmin.undoPoint')}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={value.length === 0}
              onClick={() => onChange([])}
            >
              {t('sectorsAdmin.clearPolygon')}
            </Button>
          </>
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t('sectorsAdmin.geojson')}</span>
        <textarea
          className="min-h-24 rounded-lg border-2 border-slate-500 p-2 font-mono text-sm"
          value={text}
          readOnly={readOnly}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {error && <p className="font-semibold text-red-700">{error}</p>}
      {!readOnly && (
        <Button type="button" variant="secondary" onClick={applyGeojson}>
          {t('sectorsAdmin.applyGeojson')}
        </Button>
      )}
    </div>
  );
}
