import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireSetupAccess } from '@/features/setup/data';
import { pageTitleClass } from '@/components/page-title-class';

/**
 * Settings (AC-9, design §8.1): `OWNER` or `DIRECTOR`. The same forms as the wizard, without the
 * stepper. Its pages are the sidebar's Settings submenu (docs/design/ui-redesign); each page checks
 * its own roles (AC-10).
 */
export default async function SettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireSetupAccess();
  const t = await getTranslations('settings');
  return (
    <div className="flex flex-col gap-6" data-testid="settings-page">
      <h1 className={pageTitleClass}>{t('title')}</h1>
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
