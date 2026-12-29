import type { Locale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

/** The same pictures as `flag-*.svg` of the login pages (docker/keycloak/themes/myschool). */
const DRAWING: Record<Locale, React.ReactNode> = {
  fr: (
    <>
      <rect width="24" height="16" fill="#fff" />
      <path fill="#000091" d="M0 0h8v16H0z" />
      <path fill="#e1000f" d="M16 0h8v16h-8z" />
    </>
  ),
  ar: (
    <>
      <path fill="#e70013" d="M0 0h24v16H0z" />
      <circle cx="12" cy="8" r="4.6" fill="#fff" />
      <circle cx="12" cy="8" r="3.4" fill="#e70013" />
      <circle cx="13" cy="8" r="2.75" fill="#fff" />
      <path
        fill="#e70013"
        d="m13.3 5.9.5 1.45 1.55.02-1.24.93.46 1.48-1.27-.89-1.27.89.46-1.48-1.24-.93 1.55-.02z"
      />
    </>
  ),
};

/** Flag of a language: France for French, Tunisia for Arabic (IMP-005). Decorative: name the language next to it. */
export function Flag({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 16"
      className={cn('h-4 w-6 shrink-0 rounded-[2px] ring-1 ring-foreground/15', className)}
    >
      {DRAWING[locale]}
    </svg>
  );
}
