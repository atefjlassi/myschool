import { setRequestLocale } from 'next-intl/server';
import { cookies } from 'next/headers';
import { getMe } from '@/features/me/data';
import { DraftScopeProvider } from '@/components/use-form-draft';
import { AccessStopped } from '@/features/shell/AccessStopped';
import { AppShell } from '@/features/shell/AppShell';
import { isSidebarCollapsed, SIDEBAR_COOKIE } from '@/features/shell/sidebar-state';
import { TenantBanners } from '@/features/shell/TenantBanners';
import { requireSession } from '@/lib/auth/get-session';
import { todayInTunis } from '@/lib/dates';

/** Every page of the app group needs a session (proxy.ts redirects too, but never rely on it). */
export default async function AppLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession();
  const [me, jar] = await Promise.all([getMe(), cookies()]);
  // F-107 AC-23: nothing is left to open, only to sign out.
  if (me.accessStopped) return <AccessStopped />;
  return (
    <AppShell
      me={me}
      activeTenantId={session.activeTenantId}
      sidebarCollapsed={isSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value)}
      banners={<TenantBanners me={me} today={todayInTunis()} />}
    >
      {/* F-101 AC-11: unsaved wizard drafts are keyed per signed-in user. */}
      <DraftScopeProvider userId={me.user.id}>{children}</DraftScopeProvider>
    </AppShell>
  );
}
