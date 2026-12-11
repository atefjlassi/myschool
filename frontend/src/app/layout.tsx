import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MySchool',
};

// Locale segment, dir="rtl" for Arabic and fonts arrive with i18n in F-003 (ADR-0007).
export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="fr" dir="ltr" className="h-full antialiased">
      <body className="min-h-full bg-zinc-50 text-zinc-900">{children}</body>
    </html>
  );
}
