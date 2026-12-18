// F-101 seed of the stub, mirroring R__local_seed.sql: Les Oliviers (org A) is fully set up
// (establishment E1, year 2026-2027, levels 1B..9B, 2 classes per level, Cantine + Transport, every
// step + DONE). Stub only: a second establishment E2 in org A with nothing set up (director scope
// specs). Every other organization is empty. No import from data.mjs (it calls us at load).
import { readFileSync } from 'node:fs';

const ORG_A = '0193b1c2-7a00-7000-8000-00000000000a';
const E1 = '0193b1c2-7a00-7000-8000-000000000501';
const E2 = '0193b1c2-7a00-7000-8000-000000000502';
const YEAR = '0193b1c2-7a00-7000-8000-000000000601';
const AT = '2026-12-01T09:00:00Z';

export const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));

export function seedSetup() {
  const establishments = new Map();
  const years = new Map();
  const offeredLevels = new Map();
  const classes = new Map();
  const services = new Map();
  const progress = [];

  const base = { createdAt: AT, updatedAt: AT, version: 0 };
  establishments.set(E1, {
    id: E1,
    tenantId: ORG_A,
    nameFr: 'École Les Oliviers',
    nameAr: 'مدرسة الزياتين',
    cycles: ['PRIMARY', 'PREPARATORY'],
    addressFr: '12 rue des Oliviers, Tunis',
    addressAr: '12 نهج الزياتين، تونس',
    phone: '+21671000011',
    directorNameFr: 'Sami Trabelsi',
    directorNameAr: 'سامي الطرابلسي',
    authorizationNumber: null,
    ...base,
  });
  establishments.set(E2, {
    id: E2,
    tenantId: ORG_A,
    nameFr: 'Lycée Les Oliviers',
    nameAr: 'معهد الزياتين',
    cycles: ['SECONDARY'],
    addressFr: null,
    addressAr: null,
    phone: null,
    directorNameFr: null,
    directorNameAr: null,
    authorizationNumber: null,
    ...base,
    createdAt: '2026-12-02T09:00:00Z',
    updatedAt: '2026-12-02T09:00:00Z',
  });
  years.set(YEAR, {
    id: YEAR,
    tenantId: ORG_A,
    establishmentId: E1,
    label: '2026-2027',
    startDate: '2026-09-15',
    endDate: '2027-06-30',
    terms: [
      {
        id: '0193b1c2-7a00-7000-8000-000000000611',
        ordinal: 1,
        startDate: '2026-09-15',
        endDate: '2026-12-19',
      },
      {
        id: '0193b1c2-7a00-7000-8000-000000000612',
        ordinal: 2,
        startDate: '2027-01-04',
        endDate: '2027-03-13',
      },
      {
        id: '0193b1c2-7a00-7000-8000-000000000613',
        ordinal: 3,
        startDate: '2027-03-29',
        endDate: '2027-06-30',
      },
    ],
    version: 0,
  });
  const levels = catalog.cycles
    .filter((c) => c.code === 'PRIMARY' || c.code === 'PREPARATORY')
    .flatMap((c) => c.levels);
  for (const level of levels) {
    const id = `0193b1c2-7a00-7000-8000-0000000007${String(level.sortOrder).padStart(2, '0')}`;
    offeredLevels.set(id, {
      id,
      tenantId: ORG_A,
      establishmentId: E1,
      academicYearId: YEAR,
      catalogLevelId: level.id,
      catalogSectionId: null,
      catalogVersion: 1,
      labelFr: level.labelFr,
      labelAr: level.labelAr,
      shortCode: level.shortCode,
      sortOrder: level.sortOrder * 100,
      active: true,
      version: 0,
    });
    for (const n of [1, 2]) {
      const classId = `0193b1c2-7a00-7000-800${n}-0000000008${String(level.sortOrder).padStart(2, '0')}`;
      classes.set(classId, {
        id: classId,
        tenantId: ORG_A,
        establishmentId: E1,
        academicYearId: YEAR,
        offeredLevelId: id,
        name: `${level.shortCode}${n}`,
        capacity: 30,
        active: true,
        version: 0,
      });
    }
  }
  for (const [id, type, nameFr, nameAr, sortOrder] of [
    ['0193b1c2-7a00-7000-8000-000000000901', 'CANTEEN', 'Cantine', 'المطعم المدرسي', 1],
    ['0193b1c2-7a00-7000-8000-000000000902', 'TRANSPORT', 'Transport', 'النقل المدرسي', 2],
  ]) {
    services.set(id, {
      id,
      tenantId: ORG_A,
      establishmentId: E1,
      type,
      nameFr,
      nameAr,
      active: true,
      sortOrder,
      version: 0,
    });
  }
  for (const [establishmentId, step] of [
    [null, 'ORGANIZATION'],
    [null, 'ESTABLISHMENTS'],
    [E1, 'ACADEMIC_YEAR'],
    [E1, 'LEVELS'],
    [E1, 'CLASSES'],
    [E1, 'SERVICES'],
    [null, 'DONE'],
  ]) {
    progress.push({ tenantId: ORG_A, establishmentId, step, completedAt: AT });
  }
  return { establishments, years, offeredLevels, classes, services, progress };
}
