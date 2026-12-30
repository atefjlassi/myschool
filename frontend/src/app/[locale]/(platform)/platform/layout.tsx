import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pageMainClass } from '@/components/page-main-class';
import { getMe } from '@/features/me/data';
import { PlatformNav } from '@/features/platform/PlatformNav';
import { UserMenu } from '@/features/shell/UserMenu';
import { currentPath, requireSession } from '@/lib/auth/get-session';

/**
 * Platform console layout: session + `PLATFORM_ADMIN` checked on the server (tenant users get
 * the forbidden page, AC-12 is enforced again by the API). The console is French only: `/ar/...`
 * is redirected to the same `/fr/...` page.
 */
export default async function PlatformLayout({
  children,
  params,
}: LayoutProps<'/[locale]/platform'>) {
  const { locale } = await params;
  await requireSession();
  const me = await getMe();
  if (!me.user.platformAdmin) redirect(`/${locale}/forbidden`);
  if (locale !== 'fr') {
    const path = (await currentPath()) ?? `/${locale}/platform`;
    redirect(path.replace(/^\/[a-z]{2}(?=\/|$)/, '/fr'));
  }
  setRequestLocale('fr');
  const t = await getTranslations('platform');

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-10 flex h-14 items-center gap-6 border-b bg-background px-4 md:px-8">
        <span
          className="font-heading text-base font-semibold max-sm:sr-only"
          data-testid="platform-title"
        >
          {t('title')}
        </span>
        <PlatformNav />
        <UserMenu displayName={me.user.displayName} roleLabels={t('roleLabel')} />
      </header>
      <main id="main" className={pageMainClass}>
        {children}
      </main>
    </div>
  );
}
