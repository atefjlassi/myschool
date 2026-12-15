import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CurrentUser } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { LanguageSwitcher } from './LanguageSwitcher';
import { MobileNav } from './MobileNav';
import type { NavItem } from './nav-items';
import { TenantSwitcher } from './TenantSwitcher';
import { UserMenu } from './UserMenu';

/** Translated role list of the active organization (or the platform-admin label). */
export function useRoleLabels(me: CurrentUser): string {
  const t = useTranslations();
  const format = useFormatter();
  const labels = me.roles.map((role) => t(`roles.${role}`));
  if (me.user.platformAdmin) labels.push(t('shell.platformAdmin'));
  return labels.length > 0 ? format.list(labels, { type: 'conjunction' }) : '';
}

/** Header (AC-21): organization, tenant switcher (≥ 2 orgs), language, user menu with logout. */
export function AppHeader({
  me,
  activeTenantId,
  navItems,
}: {
  me: CurrentUser;
  activeTenantId: string | null;
  navItems: NavItem[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const roleLabels = useRoleLabels(me);
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background px-3 sm:px-4">
      <MobileNav items={navItems} />
      <span className="hidden font-semibold md:inline">{t('common.appName')}</span>
      <span aria-hidden className="hidden text-muted-foreground md:inline">
        |
      </span>
      <span data-testid="header-organization" className="min-w-0 flex-1 truncate font-medium">
        {me.activeTenant ? organizationName(me.activeTenant, locale) : t('shell.noOrganization')}
      </span>
      <TenantSwitcher organizations={me.organizations} activeTenantId={activeTenantId} />
      <LanguageSwitcher />
      <UserMenu
        displayName={me.user.displayName}
        roleLabels={roleLabels}
        platformAdmin={me.user.platformAdmin}
      />
    </header>
  );
}
