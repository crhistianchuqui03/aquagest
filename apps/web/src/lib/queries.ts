import { useQuery } from '@tanstack/react-query';
import type {
  Outage,
  Paginated,
  SectorDetail,
  SectorFeatureCollection,
  SectorOption,
} from '@aquagest/shared';
import { apiFetch } from './api';

/** Consultas compartidas entre pantallas (misma clave = misma caché). */

export const useSectorOptions = () =>
  useQuery({
    queryKey: ['sectors', 'options'],
    queryFn: () => apiFetch<SectorOption[]>('/sectors/options'),
    staleTime: 10 * 60_000,
  });

export const useSectorDetail = (id: string | null | undefined) =>
  useQuery({
    queryKey: ['sectors', 'detail', id],
    queryFn: () => apiFetch<SectorDetail>(`/sectors/${id}`),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });

export const useSectorsGeo = () =>
  useQuery({
    queryKey: ['sectors', 'geojson'],
    queryFn: () => apiFetch<SectorFeatureCollection>('/sectors/geojson'),
    staleTime: 10 * 60_000,
  });

export const useUpcomingOutages = (sectorId?: string | null) =>
  useQuery({
    queryKey: ['outages', 'upcoming', sectorId ?? 'all'],
    queryFn: () => {
      const params = new URLSearchParams({ upcoming: 'true', pageSize: '100' });
      if (sectorId) params.set('sectorId', sectorId);
      return apiFetch<Paginated<Outage>>(`/outages?${params.toString()}`);
    },
    staleTime: 60_000,
  });

export const useUnreadCount = (enabled: boolean) =>
  useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => apiFetch<{ count: number }>('/notifications/unread-count'),
    enabled,
    refetchInterval: 60_000,
  });
