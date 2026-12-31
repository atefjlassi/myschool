import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { CurrentUser } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';
import { cn } from '@/lib/utils';
import { HeaderSearch } from './HeaderSearch';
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
 * Header (AC-21): organization, search for a student, tenant switcher (≥ 2 orgs), language, user menu
 * with logout. The app name is in the sidebar (and in the phone menu).
 */
export function AppHeader({
  me,
  activeTenantId,
  navItems,
  leading,
  className,
}: {
  me: CurrentUser;
  activeTenantId: string | null;
  /** Without a second page to go to, there is no menu button (setup wizard, teachers: F-111). */
  navItems: NavItem[];
  /** Before the organization name: the button of the desktop menu. */
  leading?: ReactNode;
  className?: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const roleLabels = useRoleLabels(me);
  return (
    <header
      className={cn(
        'sticky top-0 z-10 flex h-14 shrink-0 items-center gap-1 bg-background px-2 sm:gap-2 md:px-4',
        className,
      )}
    >
      {navItems.length > 1 && <MobileNav items={navItems} />}
      {leading}
      <span
        data-testid="header-organization"
        className="min-w-0 flex-1 truncate text-sm font-medium"
      >
        {me.activeTenant ? organizationName(me.activeTenant, locale) : t('shell.noOrganization')}
      </span>
      {navItems.some((item) => item.key === 'students') && <HeaderSearch />}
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
