import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { SelectInput } from '@/components/SelectInput';
import { Checkbox } from '@/components/ui/checkbox';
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
      className="grid gap-4 md:grid-cols-[1fr_auto_auto] md:items-end"
    >
      <Field>
        <FieldLabel htmlFor="filter-q">{t('q')}</FieldLabel>
        <Input
          id="filter-q"
          name="q"
          type="search"
          maxLength={100}
          defaultValue={query.q ?? ''}
          placeholder={t('qPlaceholder')}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="filter-sort">{t('sort')}</FieldLabel>
        <SelectInput
          id="filter-sort"
          name="sort"
          className="w-full"
          defaultValue={query.sort}
          options={ORGANIZATION_SORTS.map((sort) => ({
            value: sort,
            label: t(`sorts.${sort.replace(',', '_')}` as 'sorts.createdAt_desc'),
          }))}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" data-testid="filters-apply">
          {t('apply')}
        </Button>
        <NextLink className={buttonVariants({ variant: 'outline' })} href={basePath}>
          {t('reset')}
        </NextLink>
      </div>
      <FieldSet className="md:col-span-3">
        <FieldLegend variant="label">{t('status')}</FieldLegend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {ORGANIZATION_STATUSES.map((status) => (
            <ChoiceLabel key={status} look="chip">
              <Checkbox
                name="status"
                value={status}
                defaultChecked={query.status.includes(status)}
                data-testid={`filter-status-${status}`}
              />
              {t(`statuses.${status}`)}
            </ChoiceLabel>
          ))}
        </div>
      </FieldSet>
    </form>
  );
}
