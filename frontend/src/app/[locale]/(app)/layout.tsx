import { setRequestLocale } from 'next-intl/server';
import { getMe } from '@/features/me/data';
import { DraftScopeProvider } from '@/features/setup/use-form-draft';
import { AppShell } from '@/features/shell/AppShell';
import { TenantBanners } from '@/features/shell/TenantBanners';
import { requireSession } from '@/lib/auth/get-session';
import { todayInTunis } from '@/lib/dates';

/** Every page of the app group needs a session (proxy.ts redirects too, but never rely on it). */
export default async function AppLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession();
  const me = await getMe();
  return (
    <AppShell
      me={me}
      activeTenantId={session.activeTenantId}
      banners={<TenantBanners me={me} today={todayInTunis()} />}
    >
      {/* F-101 AC-11: unsaved wizard drafts are keyed per signed-in user. */}
      <DraftScopeProvider userId={me.user.id}>{children}</DraftScopeProvider>
    </AppShell>
  );
}
