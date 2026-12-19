// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { todayInTunis } from '@/lib/dates';
import { planExpiryBanner } from './plan-expiry';

describe('planExpiryBanner (AC-11, 15-day window)', () => {
  const today = '2026-12-15';

  it('16 days left → none', () => {
    expect(planExpiryBanner('2026-12-31', today)).toEqual({ kind: 'none' });
  });

  it('15 days left → expiresSoon(15)', () => {
    expect(planExpiryBanner('2026-12-30', today)).toEqual({ kind: 'expiresSoon', daysLeft: 15 });
  });

  it('last valid day is today → expiresSoon(0)', () => {
    expect(planExpiryBanner('2026-12-15', today)).toEqual({ kind: 'expiresSoon', daysLeft: 0 });
  });

  it('past → expired', () => {
    expect(planExpiryBanner('2026-12-14', today)).toEqual({ kind: 'expired' });
  });

  it('Tunis date boundary: 23:30 UTC is already the next day in Tunis', () => {
    const tunis = todayInTunis(new Date('2026-12-14T23:30:00Z'));
    expect(tunis).toBe('2026-12-15');
    expect(planExpiryBanner('2026-12-14', tunis)).toEqual({ kind: 'expired' });
  });

  it('ignores malformed dates', () => {
    expect(planExpiryBanner('soon', today)).toEqual({ kind: 'none' });
  });
});
