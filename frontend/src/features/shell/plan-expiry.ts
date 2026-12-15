import { daysBetween, isPlainDate } from '@/lib/dates';

/** Days before the plan expiry date from which the owner sees the banner (AC-11). */
export const PLAN_EXPIRY_WINDOW_DAYS = 15;

export type PlanExpiryBanner =
  { kind: 'none' } | { kind: 'expiresSoon'; daysLeft: number } | { kind: 'expired' };

/**
 * AC-11: `expiresOn` is the last valid day (Tunis calendar). 16+ days left → none; 0..15 →
 * expiresSoon; after that day → expired. No automatic suspension (R1).
 */
export function planExpiryBanner(expiresOn: string, todayInTunis: string): PlanExpiryBanner {
  if (!isPlainDate(expiresOn) || !isPlainDate(todayInTunis)) return { kind: 'none' };
  const daysLeft = daysBetween(todayInTunis, expiresOn);
  if (daysLeft < 0) return { kind: 'expired' };
  if (daysLeft <= PLAN_EXPIRY_WINDOW_DAYS) return { kind: 'expiresSoon', daysLeft };
  return { kind: 'none' };
}
