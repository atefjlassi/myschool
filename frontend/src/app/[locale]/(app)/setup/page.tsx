import { getTranslations } from 'next-intl/server';
import { getMe } from '@/features/me/data';
import { organizationName } from '@/features/me/org-name';

/** Setup wizard placeholder for owners (F-004 §6.5, real wizard in F-101). */
export default async function SetupPage({ params }: PageProps<'/[locale]/setup'>) {
  const { locale } = await params;
  const me = await getMe();
  const t = await getTranslations('setup');
  return (
    <section data-testid="setup-page" className="flex max-w-2xl flex-col gap-4">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      {me.activeTenant && (
        <p data-testid="setup-organization">
          {t('welcome', { organization: organizationName(me.activeTenant, locale) })}
        </p>
      )}
      <p className="rounded-lg border bg-card p-4 text-muted-foreground">{t('soon')}</p>
    </section>
  );
}
