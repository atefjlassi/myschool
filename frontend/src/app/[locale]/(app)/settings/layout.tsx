import { getTranslations, setRequestLocale } from 'next-intl/server';
import { requireSetupAccess } from '@/features/setup/data';
import { pageTitleClass } from '@/components/page-title-class';
import { SubNav } from '@/components/SubNav';

/**
 * Settings (AC-9, design §8.1): `OWNER` or `DIRECTOR`; the organization tab is the owner's only
 * (AC-10). The same forms as the wizard, without the stepper.
 */
export default async function SettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { isOwner } = await requireSetupAccess();
  const t = await getTranslations('settings');
  const items = [
    ...(isOwner
      ? [
          {
            href: '/settings/organization',
            label: t('tabs.organization'),
            testId: 'settings-tab-organization',
          },
        ]
      : []),
    {
      href: '/settings/establishments',
      label: t('tabs.establishments'),
      testId: 'settings-tab-establishments',
    },
    // F-102 (design §3.8, Q8): matricule numbering, owner only.
    ...(isOwner
      ? [
          {
            href: '/settings/matricules',
            label: t('tabs.matricules'),
            testId: 'settings-tab-matricules',
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-6" data-testid="settings-page">
      <h1 className={pageTitleClass}>{t('title')}</h1>
      <SubNav label={t('title')} items={items} />
      <div className="flex min-w-0 flex-col gap-6">{children}</div>
    </div>
  );
}
