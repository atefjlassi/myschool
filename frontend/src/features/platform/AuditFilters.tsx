import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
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
      className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto] lg:items-end"
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audit-organization">{t('filters.organization')}</Label>
        <NativeSelect
          id="audit-organization"
          name="organizationId"
          defaultValue={filters.organizationId ?? ''}
          data-testid="audit-filter-organization"
        >
          <option value="">{t('filters.all')}</option>
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.legalNameFr}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audit-action">{t('filters.action')}</Label>
        <NativeSelect
          id="audit-action"
          name="action"
          defaultValue={filters.action ?? ''}
          data-testid="audit-filter-action"
        >
          <option value="">{t('filters.all')}</option>
          {AUDIT_ACTIONS.map((action) => (
            <option key={action} value={action}>
              {t(`actions.${action}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audit-from">{t('filters.from')}</Label>
        <Input
          id="audit-from"
          name="from"
          type="date"
          defaultValue={filters.fromDate ?? ''}
          data-testid="audit-filter-from"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="audit-to">{t('filters.to')}</Label>
        <Input
          id="audit-to"
          name="to"
          type="date"
          defaultValue={filters.toDate ?? ''}
          data-testid="audit-filter-to"
        />
      </div>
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
