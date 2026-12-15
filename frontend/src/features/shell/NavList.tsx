import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { NavItem } from './nav-items';

/** Navigation entries; placeholders are shown disabled until their feature ships. */
export function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const t = useTranslations();
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.key}>
          {item.placeholder ? (
            <span
              aria-disabled="true"
              data-testid={`nav-${item.key}`}
              className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground"
            >
              {t(`nav.${item.key}`)}
              <span className="rounded bg-muted px-1.5 py-0.5 text-xs">{t('shell.soon')}</span>
            </span>
          ) : (
            <Link
              href={item.href}
              onClick={onNavigate}
              data-testid={`nav-${item.key}`}
              className={cn(
                'block rounded-md px-3 py-2 text-sm font-medium hover:bg-accent hover:text-accent-foreground',
              )}
            >
              {t(`nav.${item.key}`)}
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
