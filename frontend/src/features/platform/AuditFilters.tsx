import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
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
    <Card>
      <CardContent>
        <form
          method="get"
          action={basePath}
          data-testid="audit-filters"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto] lg:items-end"
        >
          <Field>
            <FieldLabel htmlFor="audit-organization">{t('filters.organization')}</FieldLabel>
            <NativeSelect
              id="audit-organization"
              name="organizationId"
              defaultValue={filters.organizationId ?? ''}
              data-testid="audit-filter-organization"
            >
              <NativeSelectOption value="">{t('filters.all')}</NativeSelectOption>
              {organizations.map((org) => (
                <NativeSelectOption key={org.id} value={org.id}>
                  {org.legalNameFr}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="audit-action">{t('filters.action')}</FieldLabel>
            <NativeSelect
              id="audit-action"
              name="action"
              defaultValue={filters.action ?? ''}
              data-testid="audit-filter-action"
            >
              <NativeSelectOption value="">{t('filters.all')}</NativeSelectOption>
              {AUDIT_ACTIONS.map((action) => (
                <NativeSelectOption key={action} value={action}>
                  {t(`actions.${action}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="audit-from">{t('filters.from')}</FieldLabel>
            <Input
              id="audit-from"
              name="from"
              type="date"
              defaultValue={filters.fromDate ?? ''}
              data-testid="audit-filter-from"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="audit-to">{t('filters.to')}</FieldLabel>
            <Input
              id="audit-to"
              name="to"
              type="date"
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
      </CardContent>
    </Card>
  );
}
