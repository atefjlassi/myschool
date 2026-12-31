import type { components } from '@/lib/api/schema';
import { ORG_A, ORG_B } from './auth-fixtures';

type CurrentUser = components['schemas']['CurrentUser'];

export const ORG_A_SUMMARY = {
  id: ORG_A,
  legalNameFr: 'École Les Oliviers',
  legalNameAr: 'مدرسة الزياتين',
  status: 'ACTIVE' as const,
};
export const ORG_B_SUMMARY = {
  id: ORG_B,
  legalNameFr: 'École El Amal',
  legalNameAr: 'مدرسة الأمل',
  status: 'ACTIVE' as const,
};

export function meFixture(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    user: {
      id: 'u1',
      displayName: 'Sami Trabelsi',
      email: 'owner.a@myschool.local',
      preferredLocale: 'fr',
      platformAdmin: false,
    },
    activeTenant: ORG_A_SUMMARY,
    roles: ['OWNER'],
    organizations: [ORG_A_SUMMARY],
    establishments: [],
    accessStopped: false,
    ...overrides,
  };
}
