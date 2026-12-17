import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DirectionProvider } from '@/components/direction-provider';
import { dirFor, routing } from '@/i18n/routing';
import '../globals.css';

// Committed woff2 files (OFL, see ../fonts/OFL-*.txt): the build never downloads fonts.
// Outfit is the UI font (ADR-0012); its latin subset lacks some glyphs (e.g. the "ᵉ" in "3ᵉ"),
// which fall back to Inter, so Inter stays loaded but is not preloaded.
const outfit = localFont({
  src: '../fonts/Outfit-latin-wght.woff2',
  variable: '--font-outfit-face',
  weight: '100 900',
  display: 'swap',
});
const inter = localFont({
  src: '../fonts/Inter-latin-wght.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  preload: false,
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

/** Root layout (AC-20): `<html lang dir>`, fonts, messages, Base UI direction. */
export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const dir = dirFor(locale);

  return (
    <html
      lang={locale}
      dir={dir}
      className={`${outfit.variable} ${inter.variable} ${notoArabic.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <NextIntlClientProvider>
          <DirectionProvider dir={dir}>{children}</DirectionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
