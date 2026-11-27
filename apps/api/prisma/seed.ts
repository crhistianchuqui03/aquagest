/**
 * Seed de AquaGest con datos de ejemplo de Juliaca.
 *
 * Es idempotente: puede ejecutarse en cada arranque del contenedor sin
 * duplicar datos. Los datos base (roles, sectores, horarios, usuarios,
 * cuadrillas) se actualizan con upsert; los datos de demostración
 * (incidencias, reclamo, lecturas, cortes) solo se crean una vez.
 *
 * Las coordenadas de los sectores son APROXIMADAS y solo sirven para la demo.
 */
import { PrismaClient, RoleName, type Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { formatClaimCode } from '@aquagest/shared';

const prisma = new PrismaClient();

/** Contraseña de todos los usuarios demo (documentada en el README). */
const DEMO_PASSWORD = 'AquaGest#2026';
const CONSENT_VERSION = '2026-01';

type Bounds = { west: number; south: number; east: number; north: number };

/** Rectángulo GeoJSON (lng, lat) a partir de sus límites. */
function rectangle({ west, south, east, north }: Bounds): Prisma.InputJsonObject {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  };
}

interface SectorSeed {
  code: string;
  name: string;
  description: string;
  bounds: Bounds;
  // Turnos diarios de abastecimiento [inicio, fin] (hora local).
  shifts: [string, string][];
}

const SECTORS: SectorSeed[] = [
  {
    code: 'JUL-CEN',
    name: 'Centro',
    description: 'Cercado de Juliaca, alrededores de la Plaza de Armas',
    bounds: { west: -70.14, south: -15.505, east: -70.125, north: -15.488 },
    shifts: [
      ['05:00', '10:00'],
      ['17:00', '20:00'],
    ],
  },
  {
    code: 'JUL-SAD',
    name: 'Santa Adriana',
    description: 'Zona norte',
    bounds: { west: -70.145, south: -15.488, east: -70.125, north: -15.47 },
    shifts: [['06:00', '09:00']],
  },
  {
    code: 'JUL-TAP',
    name: 'Taparachi',
    description: 'Zona este, salida a Huancané',
    bounds: { west: -70.125, south: -15.505, east: -70.105, north: -15.48 },
    shifts: [['04:00', '07:00']],
  },
  {
    code: 'JUL-RIN',
    name: 'La Rinconada',
    description: 'Zona sureste',
    bounds: { west: -70.125, south: -15.525, east: -70.105, north: -15.505 },
    shifts: [['07:00', '10:00']],
  },
  {
    code: 'JUL-CCO',
    name: 'Cerro Colorado',
    description: 'Zona sur',
    bounds: { west: -70.145, south: -15.525, east: -70.125, north: -15.505 },
    shifts: [['05:30', '08:30']],
  },
  {
    code: 'JUL-CHI',
    name: 'Chilla',
    description: 'Zona oeste',
    bounds: { west: -70.165, south: -15.505, east: -70.14, north: -15.48 },
    shifts: [['08:00', '11:00']],
  },
];

const ROLES: { name: RoleName; description: string }[] = [
  { name: RoleName.CIUDADANO, description: 'Usuario del servicio de agua' },
  { name: RoleName.OPERADOR, description: 'Atiende incidencias y reclamos' },
  { name: RoleName.SUPERVISOR, description: 'Asigna cuadrillas y revisa indicadores' },
  { name: RoleName.ADMIN, description: 'Gestiona usuarios, sectores y configuración' },
];

const USERS = [
  {
    role: RoleName.ADMIN,
    dni: '70000001',
    firstName: 'Ana',
    lastName: 'Quispe Mamani',
    email: 'admin@aquagest.local',
    phone: '951000001',
    sectorCode: null,
  },
  {
    role: RoleName.SUPERVISOR,
    dni: '70000002',
    firstName: 'Carlos',
    lastName: 'Apaza Condori',
    email: 'supervisor@aquagest.local',
    phone: '951000002',
    sectorCode: null,
  },
  {
    role: RoleName.OPERADOR,
    dni: '70000003',
    firstName: 'Rosa',
    lastName: 'Huanca Ccama',
    email: 'operador@aquagest.local',
    phone: '951000003',
    sectorCode: null,
  },
  {
    role: RoleName.CIUDADANO,
    dni: '70000004',
    firstName: 'Luis',
    lastName: 'Mamani Pari',
    email: 'ciudadano@aquagest.local',
    phone: '951000004',
    sectorCode: 'JUL-TAP',
  },
] as const;

const CREWS = [
  { name: 'Cuadrilla Norte', leaderName: 'Jorge Ticona', phone: '951100001' },
  { name: 'Cuadrilla Sur', leaderName: 'Mario Calla', phone: '951100002' },
  { name: 'Cuadrilla Desagüe', leaderName: 'Pedro Flores', phone: '951100003' },
];

/** Suma días hábiles (lunes a viernes). Los feriados se manejarán en la Fase 4. */
function addBusinessDays(from: Date, days: number): Date {
  const date = new Date(from);
  let added = 0;
  while (added < days) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) added++;
  }
  return date;
}

function daysFromNow(days: number, hour = 0): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
}

async function seedBase() {
  for (const role of ROLES) {
    await prisma.rol.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
  }

  for (const s of SECTORS) {
    const sector = await prisma.sector.upsert({
      where: { code: s.code },
      update: { name: s.name, description: s.description, boundaryGeoJson: rectangle(s.bounds) },
      create: {
        code: s.code,
        name: s.name,
        description: s.description,
        boundaryGeoJson: rectangle(s.bounds),
      },
    });

    for (let dayOfWeek = 1; dayOfWeek <= 7; dayOfWeek++) {
      for (const [startTime, endTime] of s.shifts) {
        await prisma.horarioAbastecimiento.upsert({
          where: { sectorId_dayOfWeek_startTime: { sectorId: sector.id, dayOfWeek, startTime } },
          update: { endTime },
          create: { sectorId: sector.id, dayOfWeek, startTime, endTime },
        });
      }
    }
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const u of USERS) {
    const role = await prisma.rol.findUniqueOrThrow({ where: { name: u.role } });
    const sector = u.sectorCode
      ? await prisma.sector.findUniqueOrThrow({ where: { code: u.sectorCode } })
      : null;
    await prisma.usuario.upsert({
      where: { email: u.email },
      update: { roleId: role.id, sectorId: sector?.id ?? null },
      create: {
        dni: u.dni,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        phone: u.phone,
        passwordHash,
        roleId: role.id,
        sectorId: sector?.id ?? null,
        consentAcceptedAt: new Date(),
        consentVersion: CONSENT_VERSION,
      },
    });
  }

  for (const crew of CREWS) {
    await prisma.cuadrilla.upsert({ where: { name: crew.name }, update: crew, create: crew });
  }
}

async function seedDemo() {
  // Si ya existe la incidencia demo, los datos de demostración ya se crearon.
  const already = await prisma.incidencia.findUnique({ where: { clientId: 'seed-incidencia-1' } });
  if (already) return false;

  const citizen = await prisma.usuario.findUniqueOrThrow({
    where: { email: 'ciudadano@aquagest.local' },
  });
  const operator = await prisma.usuario.findUniqueOrThrow({
    where: { email: 'operador@aquagest.local' },
  });
  const admin = await prisma.usuario.findUniqueOrThrow({
    where: { email: 'admin@aquagest.local' },
  });
  const taparachi = await prisma.sector.findUniqueOrThrow({ where: { code: 'JUL-TAP' } });
  const centro = await prisma.sector.findUniqueOrThrow({ where: { code: 'JUL-CEN' } });
  const crewNorte = await prisma.cuadrilla.findUniqueOrThrow({
    where: { name: 'Cuadrilla Norte' },
  });

  await prisma.$transaction(async (tx) => {
    // Suministro del ciudadano con 6 meses de lecturas (consumo ~15 m³/mes).
    const supply = await tx.suministro.create({
      data: {
        number: '10045872',
        address: 'Jr. Los Andes 245, Taparachi',
        ownerId: citizen.id,
        sectorId: taparachi.id,
      },
    });
    let accumulated = 1200;
    for (let monthsAgo = 6; monthsAgo >= 1; monthsAgo--) {
      accumulated += 14 + (monthsAgo % 3);
      const readingDate = new Date();
      readingDate.setMonth(readingDate.getMonth() - monthsAgo, 1);
      await tx.lecturaMedidor.create({
        data: { supplyId: supply.id, userId: citizen.id, value: accumulated, readingDate },
      });
    }

    // Incidencias: el sector se asigna automáticamente por trigger PostGIS.
    const incidents = [
      {
        clientId: 'seed-incidencia-1',
        type: 'FUGA',
        description: 'Fuga de agua en la vereda, sale con fuerza',
        latitude: -15.4935,
        longitude: -70.1345,
        address: 'Jr. San Román cdra. 3',
      },
      {
        clientId: 'seed-incidencia-2',
        type: 'SIN_AGUA',
        description: 'Dos días sin agua en toda la cuadra',
        latitude: -15.492,
        longitude: -70.115,
        address: 'Av. Huancané cdra. 12',
      },
      {
        clientId: 'seed-incidencia-3',
        type: 'DESAGUE_COLAPSADO',
        description: 'Buzón de desagüe rebalsando',
        latitude: -15.515,
        longitude: -70.135,
        address: 'Jr. Ayacucho cdra. 8',
      },
      {
        clientId: 'seed-incidencia-4',
        type: 'AGUA_TURBIA',
        description: 'El agua sale de color marrón',
        latitude: -15.5,
        longitude: -70.152,
        address: 'Pasaje Chilla s/n',
      },
    ] as const;
    for (const inc of incidents) {
      await tx.incidencia.create({ data: { ...inc, reporterId: citizen.id } });
    }
    const assigned = await tx.incidencia.update({
      where: { clientId: 'seed-incidencia-1' },
      data: { status: 'ASIGNADA', crewId: crewNorte.id },
    });
    await tx.historialEstado.createMany({
      data: [
        {
          entityType: 'INCIDENCIA',
          incidentId: assigned.id,
          toStatus: 'REPORTADA',
          changedById: citizen.id,
        },
        {
          entityType: 'INCIDENCIA',
          incidentId: assigned.id,
          fromStatus: 'REPORTADA',
          toStatus: 'ASIGNADA',
          comment: 'Asignada a Cuadrilla Norte',
          isInternal: true,
          changedById: operator.id,
        },
      ],
    });

    // Reclamo con código de seguimiento derivado del correlativo.
    const now = new Date();
    const draft = await tx.reclamo.create({
      data: {
        code: `TMP-${Date.now()}`,
        category: 'FACTURACION',
        subject: 'Recibo elevado en el último mes',
        description: 'El recibo llegó por el doble de lo habitual sin cambios en mi consumo.',
        ownerId: citizen.id,
        supplyId: supply.id,
        sectorId: taparachi.id,
        dueDate: addBusinessDays(now, 15),
      },
    });
    const claim = await tx.reclamo.update({
      where: { id: draft.id },
      data: { code: formatClaimCode(now.getFullYear(), draft.sequence), status: 'EN_REVISION' },
    });
    await tx.historialEstado.createMany({
      data: [
        { entityType: 'RECLAMO', claimId: claim.id, toStatus: 'RECIBIDO', changedById: citizen.id },
        {
          entityType: 'RECLAMO',
          claimId: claim.id,
          fromStatus: 'RECIBIDO',
          toStatus: 'EN_REVISION',
          comment: 'Se solicitó verificación de lectura',
          changedById: operator.id,
        },
      ],
    });

    // Cortes programados: uno próximo (dentro de 3 días) y uno ya finalizado.
    await tx.corteProgramado.createMany({
      data: [
        {
          sectorId: taparachi.id,
          startsAt: daysFromNow(3, 8),
          endsAt: daysFromNow(3, 16),
          reason: 'Mantenimiento de la línea de conducción',
          createdById: admin.id,
        },
        {
          sectorId: centro.id,
          startsAt: daysFromNow(-5, 9),
          endsAt: daysFromNow(-5, 13),
          reason: 'Cambio de válvulas',
          status: 'FINALIZADO',
          createdById: admin.id,
          notifiedAt: daysFromNow(-7, 9),
        },
      ],
    });
  });
  return true;
}

async function main() {
  await seedBase();
  const createdDemo = await seedDemo();

  // Verificación: cada sector debe tener geometría (trigger PostGIS).
  const withGeom = await prisma.$queryRaw<{ count: bigint }[]>`
    SELECT COUNT(*)::bigint AS count FROM sectores WHERE geom IS NOT NULL`;
  console.log(
    `Seed listo: ${SECTORS.length} sectores (${withGeom[0].count} con geometría), ` +
      `${USERS.length} usuarios, ${CREWS.length} cuadrillas` +
      (createdDemo ? ', datos de demostración creados.' : ', datos de demostración ya existían.'),
  );
}

main()
  .catch((error) => {
    console.error('Error en el seed:', error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
