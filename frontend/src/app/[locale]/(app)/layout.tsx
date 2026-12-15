import { setRequestLocale } from 'next-intl/server';
import { getMe } from '@/features/me/data';
import { AppShell } from '@/features/shell/AppShell';
import { requireSession } from '@/lib/auth/get-session';

/** Every page of the app group needs a session (proxy.ts redirects too, but never rely on it). */
export default async function AppLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await requireSession();
  const me = await getMe();
  return (
    <AppShell me={me} activeTenantId={session.activeTenantId}>
      {children}
    </AppShell>
  );
}
