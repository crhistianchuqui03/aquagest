import { useMemo, type ReactNode } from 'react';
import { GeoJSON, MapContainer, TileLayer } from 'react-leaflet';
import type { PathOptions } from 'leaflet';
import { JULIACA_CENTER, type SectorFeature, type SectorFeatureCollection } from '@aquagest/shared';

const BASE_STYLE: PathOptions = {
  color: '#075985',
  weight: 2,
  fillColor: '#0369a1',
  fillOpacity: 0.15,
};
const HIGHLIGHT_STYLE: PathOptions = {
  color: '#0c2d48',
  weight: 4,
  fillColor: '#0369a1',
  fillOpacity: 0.35,
};
const ALERT_STYLE: PathOptions = {
  color: '#991b1b',
  weight: 3,
  fillColor: '#dc2626',
  fillOpacity: 0.4,
};

interface SectorMapProps {
  sectors: SectorFeatureCollection | undefined;
  /** Sector resaltado (p. ej. el del usuario). */
  highlightId?: string | null;
  /** Sectores en rojo (con cortes). */
  alertIds?: Set<string>;
  height?: number;
  label: string;
  children?: ReactNode;
  /** Estilo propio por sector (p. ej. el mapa de calor); reemplaza los estilos base. */
  featureStyle?: (sectorId: string) => PathOptions;
  /** Líneas del tooltip; por defecto, el nombre del sector. */
  tooltip?: (feature: SectorFeature) => string[];
  /** Cambia cuando cambian los datos del estilo, para repintar las capas. */
  styleKey?: string;
}

/** Mapa de Juliaca (OpenStreetMap) con los polígonos de los sectores. */
export function SectorMap({
  sectors,
  highlightId,
  alertIds,
  height = 320,
  label,
  children,
  featureStyle,
  tooltip,
  styleKey = '',
}: SectorMapProps) {
  // GeoJSON de react-leaflet no se re-renderiza al cambiar datos: la clave lo fuerza.
  const layerKey = useMemo(
    () =>
      `${sectors?.features.length ?? 0}-${highlightId ?? ''}-${[...(alertIds ?? [])].join(',')}-${styleKey}`,
    [sectors, highlightId, alertIds, styleKey],
  );

  const styleFor = (feature?: SectorFeature): PathOptions => {
    const id = feature?.properties.id;
    if (id && featureStyle) return featureStyle(id);
    if (id && alertIds?.has(id)) return ALERT_STYLE;
    if (id && id === highlightId) return HIGHLIGHT_STYLE;
    return BASE_STYLE;
  };

  return (
    <div
      role="region"
      aria-label={label}
      className="overflow-hidden rounded-xl border-2 border-slate-300"
    >
      <MapContainer
        center={[JULIACA_CENTER.lat, JULIACA_CENTER.lng]}
        zoom={13}
        scrollWheelZoom={false}
        style={{ height, width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />
        {sectors && (
          <GeoJSON
            key={layerKey}
            data={sectors as GeoJSON.FeatureCollection}
            style={(feature) => styleFor(feature as unknown as SectorFeature)}
            onEachFeature={(feature, layer) =>
              layer.bindTooltip(
                tooltipHtml(
                  tooltip
                    ? tooltip(feature as unknown as SectorFeature)
                    : [(feature as unknown as SectorFeature).properties.name],
                ),
                { sticky: true },
              )
            }
          />
        )}
        {children}
      </MapContainer>
    </div>
  );
}

/** Leaflet inserta el tooltip como HTML: se escapa el texto (nombres editables). */
function tooltipHtml(lines: string[]): string {
  const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return lines.map(escape).join('<br>');
}
