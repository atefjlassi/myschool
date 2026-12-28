import NextLink from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Notice } from '@/components/Notice';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { CurrentUser } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { todayInTunis } from '@/lib/dates';
import { HomeBoard } from '@/features/home/HomeBoard';
import { PLATFORM_CONSOLE_PATH } from './nav-items';

/**
 * Home: the staff `dashboard` when there is one; otherwise (AC-22) welcome, active organization and
 * translated roles, from `GET /me`.
 */
export function HomeContent({
  me,
  tenantChanged,
  dashboard = null,
  today = todayInTunis(),
  boardWrites = false,
}: {
  me: CurrentUser;
  tenantChanged: boolean;
  dashboard?: ReactNode;
  today?: string;
  boardWrites?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const org = me.activeTenant ? organizationName(me.activeTenant, locale) : null;
  const notice = tenantChanged && org && (
    <Notice tone="warning" role="status" testId="tenant-changed-notice">
      {t('home.tenantChanged', { organization: org })}
    </Notice>
  );
  if (dashboard) {
    return (
      <div className="flex flex-col gap-5">
        {notice}
        {dashboard}
      </div>
    );
  }
  return (
    <section className="flex max-w-2xl flex-col gap-6">
      {notice}
      <HomeBoard name={me.user.displayName} today={today} writes={boardWrites} />
      {org ? (
        <Card>
          <CardContent>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
              <dt className="text-muted-foreground">{t('home.organization')}</dt>
              <dd data-testid="home-organization">{org}</dd>
              <dt className="text-muted-foreground">{t('home.roles')}</dt>
              <dd data-testid="home-roles">
                {me.roles.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {me.roles.map((role) => (
                      <li key={role}>
                        <Badge variant="secondary">{t(`roles.${role}`)}</Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  t('home.noRoles')
                )}
              </dd>
            </dl>
          </CardContent>
        </Card>
      ) : me.user.platformAdmin ? (
        <Card data-testid="home-platform-admin">
          <CardContent className="flex flex-col items-start gap-4">
            <p>{t('home.platformAdminNoTenant')}</p>
            <NextLink
              className={buttonVariants()}
              href={PLATFORM_CONSOLE_PATH}
              data-testid="home-platform-console"
            >
              {t('shell.platformConsole')}
            </NextLink>
          </CardContent>
        </Card>
      ) : (
        <Notice testId="home-no-tenant">{t('home.noTenant')}</Notice>
      )}
    </section>
  );
}
