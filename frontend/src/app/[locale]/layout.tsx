import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DirectionProvider } from '@/components/direction-provider';
import { Toaster } from '@/components/ui/sonner';
import { THEME_COOKIE, themeFrom } from '@/features/shell/theme';
import { dirFor, routing } from '@/i18n/routing';
import { cn } from '@/lib/utils';
import '../globals.css';

// Committed woff2 files (OFL, see ../fonts/OFL-*.txt): the build never downloads fonts.
const inter = localFont({
  src: '../fonts/Inter-latin-wght.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});
const outfit = localFont({
  src: '../fonts/Outfit-latin-wght.woff2',
  variable: '--font-outfit',
  weight: '100 900',
  display: 'swap',
  // Its generated fallback would come before Noto and draw the Arabic titles in a serif font.
  adjustFontFallback: false,
});
const notoArabic = localFont({
  src: '../fonts/NotoSansArabic-arabic-wght.woff2',
  variable: '--font-noto-arabic',
  weight: '100 900',
  display: 'swap',
  // Only Arabic pages use it (via unicode coverage); don't make French pages download it.
  preload: false,
});

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: hasLocale(routing.locales, locale) ? locale : 'fr' });
  return { title: t('metadata.title') };
}

/** Root layout (AC-20): `<html lang dir>`, theme, fonts, messages, Base UI direction. */
export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const dir = dirFor(locale);
  const t = await getTranslations({ locale });
  const theme = themeFrom((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html
      lang={locale}
      dir={dir}
      className={cn(
        inter.variable,
        outfit.variable,
        notoArabic.variable,
        'h-full antialiased',
        theme === 'dark' && 'dark',
      )}
    >
      <body className="min-h-full">
        <NextIntlClientProvider>
          <DirectionProvider dir={dir}>
            {/* Before the page: it must listen when the page shows the result of the last one. */}
            <Toaster dir={dir} label={t('common.messages')} />
            {children}
          </DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
