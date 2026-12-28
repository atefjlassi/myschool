import { useTranslations } from 'next-intl';
import { Fragment, type ReactNode } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Link } from '@/i18n/navigation';

export type Crumb = { href: string; label: ReactNode; testId?: string; prefetch?: boolean };

/** Way back from a page that is not in the menu: its parents, then the page itself. */
export function PageBreadcrumb({ parents, current }: { parents: Crumb[]; current: ReactNode }) {
  const t = useTranslations('common');
  return (
    <Breadcrumb aria-label={t('breadcrumb')}>
      <BreadcrumbList>
        {parents.map(({ href, label, testId, prefetch }) => (
          <Fragment key={href}>
            <BreadcrumbItem>
              <BreadcrumbLink
                data-testid={testId}
                className="inline-flex items-center max-md:min-h-11"
                render={<Link href={href} prefetch={prefetch} />}
              >
                {label}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
          </Fragment>
        ))}
        <BreadcrumbItem>
          <BreadcrumbPage>{current}</BreadcrumbPage>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
