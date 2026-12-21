import NextLink from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { buttonVariants } from '@/components/ui/button';
import type { CurrentUser } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { pageTitleClass } from '@/components/page-title-class';
import { PLATFORM_CONSOLE_PATH } from './nav-items';

/** Home (AC-22): welcome, active organization and translated roles, from `GET /me`. */
export function HomeContent({ me, tenantChanged }: { me: CurrentUser; tenantChanged: boolean }) {
  const t = useTranslations();
  const locale = useLocale();
  const org = me.activeTenant ? organizationName(me.activeTenant, locale) : null;
  return (
    <section className="flex max-w-2xl flex-col gap-6">
      {tenantChanged && org && (
        <p
          role="status"
          data-testid="tenant-changed-notice"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {t('home.tenantChanged', { organization: org })}
        </p>
      )}
      <h1 data-testid="home-welcome" className={pageTitleClass}>
        {t('home.welcome', { name: me.user.displayName })}
      </h1>
      {org ? (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 rounded-lg border bg-card p-4 sm:grid-cols-[auto_1fr]">
          <dt className="font-medium text-muted-foreground">{t('home.organization')}</dt>
          <dd data-testid="home-organization">{org}</dd>
          <dt className="font-medium text-muted-foreground">{t('home.roles')}</dt>
          <dd data-testid="home-roles">
            {me.roles.length > 0 ? (
              <ul className="flex flex-wrap gap-2">
                {me.roles.map((role) => (
                  <li key={role} className="rounded-full bg-secondary px-2.5 py-0.5 text-sm">
                    {t(`roles.${role}`)}
                  </li>
                ))}
              </ul>
            ) : (
              t('home.noRoles')
            )}
          </dd>
        </dl>
      ) : me.user.platformAdmin ? (
        <div data-testid="home-platform-admin" className="flex flex-col items-start gap-3">
          <p className="rounded-lg border bg-card p-4">{t('home.platformAdminNoTenant')}</p>

          <NextLink
            className={buttonVariants()}
            href={PLATFORM_CONSOLE_PATH}
            data-testid="home-platform-console"
          >
            {t('shell.platformConsole')}
          </NextLink>
        </div>
      ) : (
        <p data-testid="home-no-tenant" className="rounded-lg border bg-card p-4">
          {t('home.noTenant')}
        </p>
      )}
    </section>
  );
}
