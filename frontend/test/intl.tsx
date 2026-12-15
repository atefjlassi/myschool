// Renders components with real FR/AR messages (and `dir`), as the [locale] layout does.
import { render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import ar from '../messages/ar.json';
import fr from '../messages/fr.json';
import { DirectionProvider } from '@/components/direction-provider';

export const messages = { fr, ar } as const;

export function renderWithIntl(ui: ReactElement, locale: 'fr' | 'ar' = 'fr') {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Africa/Tunis">
      <DirectionProvider dir={dir}>
        <div dir={dir} data-testid="root">
          {ui}
        </div>
      </DirectionProvider>
    </NextIntlClientProvider>,
  );
}
