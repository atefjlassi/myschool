import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { DateInput } from '@/components/DateInput';
import { SelectInput } from '@/components/SelectInput';
import { Button, buttonVariants } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { AUDIT_ACTIONS, type AuditFilters as Filters } from './types';

/** AC-21 filters (GET form): organization, action, date range (Tunis days, both inclusive). */
export function AuditFilters({
  filters,
  organizations,
  basePath,
}: {
  filters: Filters;
  organizations: Array<{ id: string; legalNameFr: string }>;
  basePath: string;
}) {
  const t = useTranslations('platform.audit');
  return (
    <form
      method="get"
      action={basePath}
      data-testid="audit-filters"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto] lg:items-end"
    >
      <Field>
        <FieldLabel htmlFor="audit-organization">{t('filters.organization')}</FieldLabel>
        <SelectInput
          id="audit-organization"
          name="organizationId"
          defaultValue={filters.organizationId ?? ''}
          data-testid="audit-filter-organization"
          className="w-full"
          options={[
            { value: '', label: t('filters.all') },
            ...organizations.map((org) => ({ value: org.id, label: org.legalNameFr })),
          ]}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="audit-action">{t('filters.action')}</FieldLabel>
        <SelectInput
          id="audit-action"
          name="action"
          defaultValue={filters.action ?? ''}
          data-testid="audit-filter-action"
          className="w-full"
          options={[
            { value: '', label: t('filters.all') },
            ...AUDIT_ACTIONS.map((action) => ({
              value: action,
              label: t(`actions.${action}`),
            })),
          ]}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="audit-from">{t('filters.from')}</FieldLabel>
        <DateInput
          id="audit-from"
          name="from"
          defaultValue={filters.fromDate ?? ''}
          data-testid="audit-filter-from"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="audit-to">{t('filters.to')}</FieldLabel>
        <DateInput
          id="audit-to"
          name="to"
          defaultValue={filters.toDate ?? ''}
          data-testid="audit-filter-to"
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" data-testid="audit-filters-apply">
          {t('filters.apply')}
        </Button>
        <NextLink className={buttonVariants({ variant: 'outline' })} href={basePath}>
          {t('filters.reset')}
        </NextLink>
      </div>
    </form>
  );
}
