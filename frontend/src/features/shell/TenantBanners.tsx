import { TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { CurrentUser } from '@/features/me/data';
import { formatPlainDate } from '@/lib/dates';
import { planExpiryBanner } from './plan-expiry';

/**
 * Tenant shell banners (F-004 §10.2): suspended organization (everyone, AC-8) and plan expiry
 * within 15 days (owners only, AC-11 — `activeTenantPlan` is only sent to owners).
 */
export function TenantBanners({ me, today }: { me: CurrentUser; today: string }) {
  const t = useTranslations('banners');
  const locale = useLocale();
  const suspended = me.activeTenant?.status === 'SUSPENDED';
  const plan = me.activeTenantPlan;
  const expiry = plan ? planExpiryBanner(plan.expiresOn, today) : { kind: 'none' as const };

  if (!suspended && expiry.kind === 'none') return null;
  return (
    <div className="mb-4 flex flex-col gap-2">
      {suspended && (
        <p
          role="status"
          data-testid="banner-suspended"
          className="flex items-start gap-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900"
        >
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="font-semibold">{t('suspended.title')}</strong>{' '}
            {t('suspended.description')}
          </span>
        </p>
      )}
      {plan && expiry.kind !== 'none' && (
        <p
          role="status"
          data-testid="banner-plan-expiry"
          className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            {expiry.kind === 'expired'
              ? t('planExpired', { date: formatPlainDate(plan.expiresOn, locale) })
              : t('planExpiresSoon', {
                  date: formatPlainDate(plan.expiresOn, locale),
                  days: expiry.daysLeft,
                })}
          </span>
        </p>
      )}
    </div>
  );
}
