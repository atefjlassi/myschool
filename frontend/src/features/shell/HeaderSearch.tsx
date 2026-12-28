'use client';

import { SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useHydrated } from '@/components/use-hydrated';
import { Link, usePathname } from '@/i18n/navigation';

/** Pages with their own search for a student: the shortcut goes there. */
const OWN_SEARCH: Partial<Record<string, string>> = {
  '/': 'home-search',
  '/students': 'students-search',
};

/**
 * Finds a student from any page (Ctrl or Cmd + K). A plain GET form that lands on the student list; on a
 * narrow screen, a link to it.
 */
export function HeaderSearch() {
  const t = useTranslations('home');
  const locale = useLocale();
  const hydrated = useHydrated();
  const pathname = usePathname();
  const input = useRef<HTMLInputElement>(null);
  const own = OWN_SEARCH[pathname];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey)
        return;
      const field = own ? document.getElementById(own) : input.current;
      // Behind an open dialog.
      if (!(field instanceof HTMLInputElement) || field.closest('[inert], [aria-hidden="true"]')) {
        return;
      }
      e.preventDefault();
      field.focus();
      field.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [own]);

  if (own) return null;
  return (
    <>
      <form
        role="search"
        action={`/${locale}/students`}
        method="get"
        className="relative hidden w-60 shrink-0 lg:block xl:w-72"
        data-testid="header-search"
      >
        <label htmlFor="header-search" className="sr-only">
          {t('searchLabel')}
        </label>
        <input type="hidden" name="status" value="ALL" />
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-4 text-muted-foreground"
        />
        <Input
          ref={input}
          id="header-search"
          name="q"
          type="search"
          dir="auto"
          autoComplete="off"
          required
          minLength={2}
          maxLength={100}
          placeholder={t('searchLabel')}
          title={t('searchPlaceholder')}
          aria-keyshortcuts="Control+K Meta+K"
          className="peer px-8.5"
          data-testid="header-search-input"
        />
        {hydrated && (
          <kbd
            aria-hidden
            className="pointer-events-none absolute inset-y-0 end-2 my-auto hidden h-5 rounded-sm border bg-muted px-1.5 font-sans text-xs leading-4.5 text-muted-foreground peer-placeholder-shown:block peer-focus:hidden"
          >
            <bdi dir="ltr">{/Mac/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'}</bdi>
          </kbd>
        )}
      </form>
      <Link
        href="/students"
        prefetch={false}
        aria-label={t('searchLabel')}
        className={buttonVariants({ variant: 'ghost', size: 'icon', className: 'lg:hidden' })}
        data-testid="header-search-link"
      >
        <SearchIcon />
      </Link>
    </>
  );
}
