import NextLink from 'next/link';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { getMe } from '@/features/me/data';
import { CONSOLE_AUDIT, CONSOLE_ORGANIZATIONS } from '@/features/platform/paths';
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
      <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b bg-background px-3 md:px-4">
        <span className="font-semibold" data-testid="platform-title">
          {t('title')}
        </span>
        <nav aria-label={t('nav.label')} className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          <NextLink
            href={CONSOLE_ORGANIZATIONS}
            data-testid="platform-nav-organizations"
            className={buttonVariants({ variant: 'ghost' })}
          >
            {t('nav.organizations')}
          </NextLink>
          <NextLink
            href={CONSOLE_AUDIT}
            data-testid="platform-nav-audit"
            className={buttonVariants({ variant: 'ghost' })}
          >
            {t('nav.audit')}
          </NextLink>
          <NextLink
            href="/fr"
            className={buttonVariants({ variant: 'ghost', className: 'text-muted-foreground' })}
          >
            {t('nav.backToApp')}
          </NextLink>
        </nav>
        <UserMenu displayName={me.user.displayName} roleLabels={t('roleLabel')} />
      </header>
      <main id="main" className="min-w-0 flex-1 p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
