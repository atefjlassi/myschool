import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { CurrentUser } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { cn } from '@/lib/utils';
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

/**
 * Header (AC-21): organization, tenant switcher (≥ 2 orgs), language, user menu with logout. The
 * app name is in the sidebar (and in the phone menu).
 */
export function AppHeader({
  me,
  activeTenantId,
  navItems,
  className,
}: {
  me: CurrentUser;
  activeTenantId: string | null;
  /** Empty in the setup wizard: no menu button. */
  navItems: NavItem[];
  className?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const roleLabels = useRoleLabels(me);
  return (
    <header
      className={cn(
        'sticky top-0 z-40 flex h-16 shrink-0 items-center gap-1 border-b bg-white px-2 sm:gap-3 sm:px-6 lg:px-8 dark:bg-gray-900',
        className,
      )}
    >
      {navItems.length > 0 && <MobileNav items={navItems} />}
      <span
        data-testid="header-organization"
        className="min-w-0 flex-1 truncate text-base font-semibold text-gray-800 dark:text-white/90"
      >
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
