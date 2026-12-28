import { useLocale, useTranslations } from 'next-intl';
import { Notice } from '@/components/Notice';
import type { CurrentUser } from '@/features/me/data';
import { formatPlainDate } from '@/lib/dates';
import { OnlyOn } from './OnlyOn';
import { planExpiryBanner } from './plan-expiry';

/**
 * Tenant shell banners (F-004 §10.2): suspended organization (everyone, on every page, AC-8) and
 * plan expiry within 15 days (AC-11, on the home page: `activeTenantPlan` is only sent to owners).
 */
export function TenantBanners({ me, today }: { me: CurrentUser; today: string }) {
  const t = useTranslations('banners');
  const locale = useLocale();
  const suspended = me.activeTenant?.status === 'SUSPENDED';
  const plan = me.activeTenantPlan;
  const expiry = plan ? planExpiryBanner(plan.expiresOn, today) : { kind: 'none' as const };

  return (
    <>
      {suspended && (
        <Notice tone="destructive" role="status" testId="banner-suspended" className="mb-4">
          <p>
            <strong>{t('suspended.title')}</strong> {t('suspended.description')}
          </p>
        </Notice>
      )}
      {plan && expiry.kind !== 'none' && (
        <OnlyOn path="/">
          <Notice tone="warning" role="status" testId="banner-plan-expiry" className="mb-4">
            {expiry.kind === 'expired'
              ? t('planExpired', { date: formatPlainDate(plan.expiresOn, locale) })
              : t('planExpiresSoon', {
                  date: formatPlainDate(plan.expiresOn, locale),
                  days: expiry.daysLeft,
                })}
          </Notice>
        </OnlyOn>
      )}
    </>
  );
}
