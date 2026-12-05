// Constantes y tipos compartidos entre la API y la web.
// Los valores de los enums coinciden con los del esquema de Prisma.

export const ROLE_NAMES = ['CIUDADANO', 'OPERADOR', 'SUPERVISOR', 'ADMIN'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const INCIDENT_TYPES = [
  'FUGA',
  'DESAGUE_COLAPSADO',
  'AGUA_TURBIA',
  'SIN_AGUA',
  'BAJA_PRESION',
  'OTRO',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export const INCIDENT_STATUSES = [
  'REPORTADA',
  'EN_REVISION',
  'ASIGNADA',
  'EN_ATENCION',
  'RESUELTA',
  'DESCARTADA',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export const CLAIM_CATEGORIES = ['FACTURACION', 'CALIDAD_SERVICIO', 'ATENCION'] as const;
export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number];

export const CLAIM_STATUSES = [
  'RECIBIDO',
  'EN_REVISION',
  'EN_ATENCION',
  'RESUELTO',
  'RECHAZADO',
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

export const OUTAGE_STATUSES = ['PROGRAMADO', 'EN_CURSO', 'FINALIZADO', 'CANCELADO'] as const;
export type OutageStatus = (typeof OUTAGE_STATUSES)[number];

/** Valores por defecto de reglas de negocio (configurables por entorno en la API). */
export const BUSINESS_DEFAULTS = {
  claimResponseBusinessDays: 15,
  anomalyThresholdPercent: 40,
  outageNoticeHours: 48,
  maxPhotosPerIncident: 3,
  maxUploadMb: 5,
  allowedImageMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
} as const;

/** Zona horaria operativa de SEDA Juliaca. */
export const TIMEZONE = 'America/Lima';

/** Centro aproximado de Juliaca (Plaza de Armas) para mapas. */
export const JULIACA_CENTER = { lat: -15.4995, lng: -70.1332 } as const;

/** Prefijo del código de seguimiento de reclamos: AQG-AAAA-NNNNNN. */
export const CLAIM_CODE_PREFIX = 'AQG';

export function formatClaimCode(year: number, sequence: number): string {
  return `${CLAIM_CODE_PREFIX}-${year}-${String(sequence).padStart(6, '0')}`;
}

// ------------------------- Identidad y validación ---------------------

/** Roles del personal de SEDA (acceden al panel de operaciones). */
export const STAFF_ROLES: readonly RoleName[] = ['OPERADOR', 'SUPERVISOR', 'ADMIN'];

export const isStaffRole = (role: RoleName): boolean => STAFF_ROLES.includes(role);

/** DNI peruano: 8 dígitos. */
export const DNI_REGEX = /^\d{8}$/;
/** Celular peruano: 9 dígitos, empieza con 9. */
export const PHONE_REGEX = /^9\d{8}$/;
/** Número de suministro del recibo: 6 a 12 dígitos. */
export const SUPPLY_NUMBER_REGEX = /^\d{6,12}$/;
/** Contraseña: 8 a 72 caracteres (límite de bcrypt), con al menos una letra y un número. */
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

/** Usuario autenticado tal como lo ve el cliente (sin datos sensibles). */
export interface AuthUser {
  id: string;
  dni: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  role: RoleName;
  sectorId: string | null;
}

/** Respuesta de login, registro y refresh. El refresh token va en una cookie httpOnly. */
export interface AuthSession {
  accessToken: string;
  /** Segundos de vida del access token. */
  expiresIn: number;
  user: AuthUser;
}

export interface SectorOption {
  id: string;
  code: string;
  name: string;
}

export interface UserSummary extends AuthUser {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface HealthStatus {
  status: 'ok' | 'error';
  database: 'up' | 'down';
  postgis: string | null;
  timestamp: string;
}

// ---------------------- Sectores, horarios y cortes ---------------------

export * from './time';

export const NOTIFICATION_CHANNELS = ['WEB_PUSH', 'WHATSAPP', 'IN_APP'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/** Geometrías admitidas para el límite de un sector (coordenadas [lng, lat]). */
export type SectorBoundary =
  | { type: 'Polygon'; coordinates: number[][][] }
  | { type: 'MultiPolygon'; coordinates: number[][][][] };

export interface ScheduleItem {
  id?: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  notes?: string | null;
}

export interface SectorDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  boundary: SectorBoundary | null;
  schedules: ScheduleItem[];
}

/** Sector para mapas públicos (GeoJSON Feature). */
export interface SectorFeature {
  type: 'Feature';
  geometry: SectorBoundary;
  properties: { id: string; code: string; name: string };
}

export interface SectorFeatureCollection {
  type: 'FeatureCollection';
  features: SectorFeature[];
}

export interface Outage {
  id: string;
  sectorId: string;
  sectorName: string;
  startsAt: string;
  endsAt: string;
  reason: string;
  status: OutageStatus;
  isEmergency: boolean;
  cancelReason: string | null;
  notifiedAt: string | null;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  /** Ruta de la app a la que lleva el aviso (p. ej. /app/cortes). */
  url: string | null;
  outageId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
}

// ------------------------------ Incidencias ------------------------------

/** Estados que cuentan como "abiertos" (aún requieren trabajo de SEDA). */
export const OPEN_INCIDENT_STATUSES: readonly IncidentStatus[] = [
  'REPORTADA',
  'EN_REVISION',
  'ASIGNADA',
  'EN_ATENCION',
];

/** Cambios de estado permitidos. Resueltas y descartadas pueden reabrirse a revisión. */
export const INCIDENT_TRANSITIONS: Record<IncidentStatus, readonly IncidentStatus[]> = {
  REPORTADA: ['EN_REVISION', 'ASIGNADA', 'DESCARTADA'],
  EN_REVISION: ['ASIGNADA', 'DESCARTADA'],
  ASIGNADA: ['EN_ATENCION', 'EN_REVISION', 'DESCARTADA'],
  EN_ATENCION: ['RESUELTA', 'ASIGNADA'],
  RESUELTA: ['EN_REVISION'],
  DESCARTADA: ['EN_REVISION'],
};

export const canTransition = (from: IncidentStatus, to: IncidentStatus): boolean =>
  INCIDENT_TRANSITIONS[from].includes(to);

/** Punto del mapa público: sin datos personales ni fotos. */
export interface IncidentMapPoint {
  id: string;
  number: number;
  type: IncidentType;
  status: IncidentStatus;
  latitude: number;
  longitude: number;
  sectorName: string | null;
  createdAt: string;
}

export interface IncidentPhoto {
  id: string;
  mimeType: string;
  sizeBytes: number;
}

export interface IncidentHistoryItem {
  id: string;
  fromStatus: IncidentStatus | null;
  toStatus: IncidentStatus;
  comment: string | null;
  /** Comentario interno: solo lo ve el personal de SEDA. */
  isInternal: boolean;
  changedBy: string | null;
  createdAt: string;
}

export interface IncidentSummary {
  id: string;
  number: number;
  type: IncidentType;
  status: IncidentStatus;
  description: string;
  latitude: number;
  longitude: number;
  address: string | null;
  sectorId: string | null;
  sectorName: string | null;
  crewId: string | null;
  crewName: string | null;
  photoCount: number;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface IncidentDetail extends IncidentSummary {
  photos: IncidentPhoto[];
  history: IncidentHistoryItem[];
  /** Solo para el personal: quién reportó y cómo contactarlo. */
  reporter: { name: string; phone: string } | null;
}

export interface Crew {
  id: string;
  name: string;
  leaderName: string | null;
  phone: string | null;
  isActive: boolean;
  openIncidents: number;
}

// ------------------------------- Reclamos --------------------------------

export * from './business-days';

/** Estados en trámite: aún cuentan para el plazo de respuesta. */
export const OPEN_CLAIM_STATUSES: readonly ClaimStatus[] = [
  'RECIBIDO',
  'EN_REVISION',
  'EN_ATENCION',
];

/**
 * Avance del trámite. Resuelto y Rechazado no están aquí: se llega a ellos
 * solo con una respuesta formal, desde cualquier estado en trámite.
 */
export const CLAIM_STATUS_FLOW: Record<ClaimStatus, readonly ClaimStatus[]> = {
  RECIBIDO: ['EN_REVISION'],
  EN_REVISION: ['EN_ATENCION'],
  EN_ATENCION: [],
  RESUELTO: [],
  RECHAZADO: [],
};

export const isClaimOpen = (status: ClaimStatus): boolean => OPEN_CLAIM_STATUSES.includes(status);

export interface ClaimHistoryItem {
  id: string;
  fromStatus: ClaimStatus | null;
  toStatus: ClaimStatus;
  comment: string | null;
  isInternal: boolean;
  changedBy: string | null;
  createdAt: string;
}

export interface ClaimSummary {
  id: string;
  code: string;
  category: ClaimCategory;
  status: ClaimStatus;
  subject: string;
  supplyNumber: string | null;
  createdAt: string;
  dueDate: string;
  /** Días hábiles restantes (negativo = vencido); null si ya está cerrado. */
  businessDaysLeft: number | null;
  overdue: boolean;
  respondedAt: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  /** Solo para el personal. */
  ownerName: string | null;
}

export interface ClaimDetail extends ClaimSummary {
  description: string;
  sectorName: string | null;
  response: string | null;
  closedAt: string | null;
  history: ClaimHistoryItem[];
  attachments: { id: string; mimeType: string; sizeBytes: number }[];
  /** Solo para el personal: datos de contacto del ciudadano. */
  owner: { name: string; dni: string; phone: string; email: string } | null;
}

export interface SupplySummary {
  id: string;
  number: string;
  address: string | null;
  sectorName: string | null;
}

export interface StaffOption {
  id: string;
  name: string;
  role: RoleName;
}

// ---------------------------- Consumo y lecturas -------------------------

export * from './consumption';

export interface MeterReading {
  id: string;
  /** AAAA-MM-DD */
  readingDate: string;
  value: number;
  consumption: number | null;
  averageConsumption: number | null;
  deviationPercent: number | null;
  isAnomalous: boolean;
  hasPhoto: boolean;
  createdAt: string;
}

export interface ReadingsOverview {
  supply: SupplySummary;
  /** Más reciente primero. */
  readings: MeterReading[];
  periods: import('./consumption').ConsumptionPeriod[];
  /** Promedio mensual de los últimos periodos (null sin historial). */
  average: number | null;
  thresholdPercent: number;
}

/** Fila del panel: lectura anómala con su suministro y titular. */
export interface AnomalousReading extends MeterReading {
  supplyId: string;
  supplyNumber: string;
  ownerName: string | null;
  ownerPhone: string | null;
  sectorName: string | null;
}

// ------------------------- Dashboard, reportes y auditoría -------------------------

/** Periodos del dashboard (días hacia atrás desde hoy en Lima). */
export const DASHBOARD_RANGES = [7, 30, 90] as const;

/** Fila del mapa de calor: actividad de cada sector en el periodo. */
export interface SectorActivity {
  sectorId: string;
  name: string;
  /** Incidencias reportadas en el periodo. */
  incidents: number;
  /** Incidencias abiertas hoy (de cualquier fecha). */
  openIncidents: number;
  /** Reclamos en trámite hoy. */
  openClaims: number;
}

export interface DashboardSummary {
  /** Periodo en fechas locales de Lima (AAAA-MM-DD, ambos incluidos). */
  from: string;
  to: string;
  generatedAt: string;
  incidents: {
    /** Abiertas hoy, sin importar la fecha del reporte. */
    open: number;
    openByType: Record<IncidentType, number>;
    reported: number;
    resolved: number;
    /** Horas promedio entre el reporte y la resolución (resueltas en el periodo). */
    avgResolutionHours: number | null;
    /** Abiertas sin cuadrilla asignada. */
    unassigned: number;
  };
  claims: {
    /** En trámite hoy por estado; RESUELTO/RECHAZADO = cerrados en el periodo. */
    byStatus: Record<ClaimStatus, number>;
    open: number;
    overdue: number;
    filed: number;
    /** Horas promedio entre la presentación y la respuesta formal. */
    avgResponseHours: number | null;
    /** % de respuestas emitidas dentro del plazo (respondidas en el periodo). */
    onTimePercent: number | null;
  };
  readings: { anomalous: number };
  sectors: SectorActivity[];
  /** Incidencias sin sector (fuera de los polígonos). */
  incidentsWithoutSector: number;
}

export const EXPORT_TYPES = ['incidencias', 'reclamos', 'lecturas-anomalas', 'auditoria'] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

/** Máximo de filas por archivo CSV (se avisa si se recorta). */
export const EXPORT_MAX_ROWS = 10_000;

export interface AuditLogEntry {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId: string | null;
  user: { id: string; name: string; email: string; role: RoleName } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
}

/** Entidades que registran auditoría (para los filtros del panel). */
export const AUDIT_ENTITIES = [
  'Incidencia',
  'Reclamo',
  'CorteProgramado',
  'Sector',
  'Cuadrilla',
  'Usuario',
  'Suministro',
  'LecturaMedidor',
  'Reporte',
] as const;
