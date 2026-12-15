import type { components } from '@/lib/api/schema';

type Organization = Pick<
  components['schemas']['OrganizationSummary'],
  'legalNameFr' | 'legalNameAr'
>;

/** Organization name in the UI locale: AR name in `ar` when present, FR otherwise (AR is optional). */
export function organizationName(org: Organization, locale: string): string {
  return locale === 'ar' && org.legalNameAr ? org.legalNameAr : org.legalNameFr;
}
