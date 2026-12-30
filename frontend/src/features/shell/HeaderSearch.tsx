'use client';

import { SearchIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { SearchInput } from '@/components/SearchInput';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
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
        className="hidden w-60 shrink-0 lg:block xl:w-72"
        data-testid="header-search"
      >
        <Label htmlFor="header-search" className="sr-only">
          {t('searchLabel')}
        </Label>
        <input type="hidden" name="status" value="ALL" />
        <SearchInput
          ref={input}
          id="header-search"
          name="q"
          required
          minLength={2}
          maxLength={100}
          placeholder={t('searchLabel')}
          aria-description={t('searchPlaceholder')}
          aria-keyshortcuts="Control+K Meta+K"
          data-testid="header-search-input"

          end={
            hydrated && (
              <Kbd
                aria-hidden
                dir="ltr"
                className="group-focus-within/input-group:hidden group-has-[input:not(:placeholder-shown)]/input-group:hidden"
              >
                {/Mac/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'}
              </Kbd>
            )
          }
        />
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
