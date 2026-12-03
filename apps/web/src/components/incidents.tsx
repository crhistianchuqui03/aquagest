import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMapEvents } from 'react-leaflet';
import {
  JULIACA_CENTER,
  type IncidentHistoryItem,
  type IncidentMapPoint,
  type IncidentStatus,
  type IncidentType,
} from '@aquagest/shared';
import { useT } from '../i18n';
import { apiFetchBlob } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { STATUS_BADGE, TYPE_COLORS, TYPE_ICONS } from '../lib/incidents';
import { cx } from './ui';

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function TypeIcon({ type, size = 24 }: { type: IncidentType; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TYPE_ICONS[type]} />
    </svg>
  );
}

export function TypeDot({ type }: { type: IncidentType }) {
  return (
    <span
      aria-hidden="true"
      className="mt-1.5 inline-block h-3.5 w-3.5 shrink-0 rounded-full"
      style={{ background: TYPE_COLORS[type] }}
    />
  );
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  const t = useT();
  return (
    <span
      className={cx(
        'whitespace-nowrap rounded px-2 py-1 text-sm font-semibold',
        STATUS_BADGE[status],
      )}
    >
      {t(`incidentStatus.${status}`)}
    </span>
  );
}

/** Mapa público de incidencias: un círculo por reporte, coloreado por tipo. */
export function IncidentMap({
  points,
  height = 320,
  label,
}: {
  points: IncidentMapPoint[];
  height?: number;
  label: string;
}) {
  const t = useT();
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
        <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILES} maxZoom={19} />
        {points.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.latitude, p.longitude]}
            radius={9}
            pathOptions={{
              color: '#ffffff',
              weight: 3,
              fillColor: TYPE_COLORS[p.type],
              fillOpacity: 1,
            }}
          >
            <Popup>
              <strong>{t(`incidentTypes.${p.type}`)}</strong>
              <br />
              {t(`incidentStatus.${p.status}`)}
              {p.sectorName ? ` · ${p.sectorName}` : ''}
              <br />
              {formatDateTime(p.createdAt)}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

function ClickToPick({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/** Mapa para marcar dónde está el problema (toque o GPS). */
export function LocationPicker({
  value,
  onPick,
  label,
}: {
  value: { lat: number; lng: number } | null;
  onPick: (lat: number, lng: number) => void;
  label: string;
}) {
  const [map, setMap] = useState<import('leaflet').Map | null>(null);
  useEffect(() => {
    if (map && value) map.setView([value.lat, value.lng], Math.max(map.getZoom(), 17));
  }, [map, value]);

  return (
    <div
      role="region"
      aria-label={label}
      className="overflow-hidden rounded-xl border-2 border-slate-300"
    >
      <MapContainer
        center={value ? [value.lat, value.lng] : [JULIACA_CENTER.lat, JULIACA_CENTER.lng]}
        zoom={value ? 17 : 14}
        style={{ height: 240, width: '100%', cursor: 'crosshair' }}
        ref={setMap}
      >
        <TileLayer attribution={OSM_ATTRIBUTION} url={OSM_TILES} maxZoom={19} />
        {value && (
          <CircleMarker
            center={[value.lat, value.lng]}
            radius={12}
            pathOptions={{ color: '#ffffff', weight: 4, fillColor: '#b91c1c', fillOpacity: 1 }}
          />
        )}
        <ClickToPick onPick={onPick} />
      </MapContainer>
    </div>
  );
}

/** Foto protegida: se descarga con el token y se muestra como blob. */
export function AuthorizedPhoto({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const t = useT();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    apiFetchBlob(src, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => !controller.signal.aborted && setFailed(true));
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (url) return <img src={url} alt={alt} className={cx('object-cover', className)} />;
  return (
    <div
      role="img"
      aria-label={alt}
      className={cx(
        'flex items-center justify-center bg-slate-200 text-sm text-slate-700',
        className,
      )}
    >
      {failed ? '—' : t('incidents.loadingPhoto')}
    </div>
  );
}

/** Línea de tiempo de un reporte (para el ciudadano sin notas internas). */
export function IncidentTimeline({
  history,
  asStaff = false,
}: {
  history: IncidentHistoryItem[];
  asStaff?: boolean;
}) {
  const t = useT();
  return (
    <ol className="flex flex-col">
      {history.map((h, i) => {
        const last = i === history.length - 1;
        return (
          <li key={h.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className={cx(
                  'mt-1 h-4 w-4 shrink-0 rounded-full',
                  h.isInternal
                    ? 'border-2 border-slate-400 bg-white'
                    : last
                      ? 'bg-agua-700'
                      : 'bg-green-700',
                )}
              />
              {!last && <span aria-hidden="true" className="w-0.5 flex-1 bg-slate-300" />}
            </div>
            <div className="flex flex-col gap-0.5 pb-4">
              <span className="font-semibold">
                {h.isInternal ? t('incidentsAdmin.internalTag') : t(`incidentStatus.${h.toStatus}`)}
                {asStaff && h.changedBy && (
                  <span className="font-normal text-slate-600">
                    {' '}
                    · {t('incidentsAdmin.by', { name: h.changedBy })}
                  </span>
                )}
              </span>
              {h.comment && <span className="text-base text-slate-800">{h.comment}</span>}
              <span className="text-sm text-slate-600">{formatDateTime(h.createdAt)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
