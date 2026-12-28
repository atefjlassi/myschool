import { setRequestLocale } from 'next-intl/server';
import { requireSetupAccess } from '@/features/setup/data';

/**
 * Settings (AC-9, design §8.1): `OWNER` or `DIRECTOR`. Its pages are the sidebar's Settings submenu
 * (docs/design/ui-redesign), each with its own title; each page checks its own roles (AC-10).
 */
export default async function SettingsLayout({
  children,
  params,
}: LayoutProps<'/[locale]/settings'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireSetupAccess();
  return (
    <div className="flex min-w-0 flex-col gap-6" data-testid="settings-page">
      {children}
    </div>
  );
}
