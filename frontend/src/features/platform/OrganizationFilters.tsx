import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { ORGANIZATION_SORTS, ORGANIZATION_STATUSES, type OrganizationListQuery } from './types';

/**
 * AC-10 filters as a plain GET form: shareable URLs, works without JavaScript. Status is
 * repeatable (`?status=TRIAL&status=ACTIVE`), search `q`, sort from the API whitelist.
 */
export function OrganizationFilters({
  query,
  basePath,
}: {
  query: OrganizationListQuery;
  basePath: string;
}) {
  const t = useTranslations('platform.organizations.filters');
  return (
    <form
      method="get"
      action={basePath}
      data-testid="organization-filters"
      className="grid gap-4 rounded-lg border bg-card p-4 md:grid-cols-[1fr_auto_auto] md:items-end"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-q">{t('q')}</Label>
        <Input
          id="filter-q"
          name="q"
          type="search"
          maxLength={100}
          defaultValue={query.q ?? ''}
          placeholder={t('qPlaceholder')}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="filter-sort">{t('sort')}</Label>
        <NativeSelect id="filter-sort" name="sort" defaultValue={query.sort}>
          {ORGANIZATION_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {t(`sorts.${sort.replace(',', '_')}` as 'sorts.createdAt_desc')}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex gap-2">
        <Button type="submit" data-testid="filters-apply">
          {t('apply')}
        </Button>

        <NextLink className={buttonVariants({ variant: 'outline' })} href={basePath}>
          {t('reset')}
        </NextLink>
      </div>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-2 md:col-span-3">
        <legend className="mb-1 text-sm font-medium">{t('status')}</legend>
        {ORGANIZATION_STATUSES.map((status) => (
          <Label key={status} className="font-normal">
            <input
              type="checkbox"
              name="status"
              value={status}
              defaultChecked={query.status.includes(status)}
              data-testid={`filter-status-${status}`}
              className="size-4"
            />
            {t(`statuses.${status}`)}
          </Label>
        ))}
      </fieldset>
    </form>
  );
}
