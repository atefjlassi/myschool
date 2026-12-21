'use client';

import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { deleteService, saveServices, updateService } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { nameOf } from './catalog-label';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import type { ServiceValues } from './schemas';
import {
  type ActionFailure,
  SERVICE_TYPES,
  type SchoolService,
  type SchoolServiceType,
  SUGGESTED_SERVICE_TYPES,
} from './types';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { useSetupAction } from './use-setup-action';
import { WarningCallout } from '@/components/WarningCallout';
import { WizardNav } from './WizardNav';

type Draft = { rows: ServiceValues[] };
const EMPTY: Draft = { rows: [] };

/** Shifts `services[i].field` errors after `created` rows were saved and removed from the list. */
function rowErrors(failure: ActionFailure, created: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, code] of Object.entries(failure.fieldErrors ?? {})) {
    const m = /^services\[(\d+)\]\.(\w+)$/.exec(field);
    if (m) out[`${Number(m[1]) - created}.${m[2]}`] = code;
  }
  return out;
}

/**
 * Step 6 / Settings "Services" (design §6.5/§8.4): suggestion chips by type (FR and AR names
 * prefilled from the messages), custom rows, the AR-name warning; zero services is allowed.
 * Saved services are edited, (de)activated or deleted in place (in use → deactivate, AC-8).
 */
export function SchoolServicesForm({
  tenantId,
  mode,
  establishmentId,
  services,
  previousHref,
  actions,
}: {
  tenantId: string;
  mode: 'wizard' | 'settings';
  establishmentId: string;
  services: SchoolService[];
  previousHref?: string | null;
  actions: {
    save: typeof saveServices;
    update: typeof updateService;
    remove: typeof deleteService;
  };
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [draft, setDraft, clearDraft] = useFormDraft<Draft>(
    draftKey(tenantId, 'services', establishmentId),
    EMPTY,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { pending, failure, saved, run } = useSetupAction();
  const existingTypes = useMemo(() => new Set(services.map((s) => s.type)), [services]);
  const suggestions = SUGGESTED_SERVICE_TYPES.filter(
    (type) => !existingTypes.has(type) && !draft.rows.some((r) => r.type === type),
  );

  function add(type: SchoolServiceType) {
    const row: ServiceValues =
      type === 'OTHER'
        ? { type, nameFr: '', nameAr: '' }
        : {
            type,
            nameFr: t(
              `services.suggestions.${type}.nameFr` as 'services.suggestions.CANTEEN.nameFr',
            ),
            nameAr: t(
              `services.suggestions.${type}.nameAr` as 'services.suggestions.CANTEEN.nameAr',
            ),
          };
    setDraft((d) => ({ rows: [...d.rows, row] }));
  }

  function setRow(index: number, field: keyof ServiceValues, value: string) {
    setDraft((d) => ({ rows: d.rows.map((r, i) => (i === index ? { ...r, [field]: value } : r)) }));
  }

  function removeRow(index: number) {
    setDraft((d) => ({ rows: d.rows.filter((_, i) => i !== index) }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const rows = draft.rows;
    setErrors({});
    run(() => actions.save({ tenantId, mode, establishmentId, rows }), {
      onSuccess: clearDraft,
      onFailure: (f) => {
        const created = (f as ActionFailure & { created?: number }).created ?? 0;
        if (created > 0) setDraft({ rows: rows.slice(created) });
        setErrors(rowErrors(f, created));
      },
    });
  }

  return (
    <form onSubmit={submit} noValidate data-testid="services-form" className="flex flex-col gap-6">
      <FormFeedback failure={failure} saved={saved} testId="services" />

      {services.length > 0 && (
        <ServiceList
          tenantId={tenantId}
          establishmentId={establishmentId}
          services={services}
          actions={actions}
          locale={locale}
        />
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          {t('services.addTitle')}
        </h2>
        <div className="flex flex-wrap gap-2" data-testid="service-suggestions">
          {suggestions.map((type) => (
            <Button
              key={type}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => add(type)}
              data-testid={`suggestion-${type}`}
            >
              <PlusIcon />
              {t(`services.types.${type}` as 'services.types.CANTEEN')}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => add('OTHER')}
            data-testid="service-custom"
          >
            <PlusIcon />
            {t('services.custom')}
          </Button>
        </div>
        {services.length === 0 && draft.rows.length === 0 && (
          <p className="text-sm text-gray-500 dark:text-gray-400" data-testid="services-empty">
            {t('services.empty')}
          </p>
        )}
        <ul className="flex flex-col gap-3">
          {draft.rows.map((row, i) => (
            <li
              key={i}
              data-testid="service-row"
              className="grid gap-3 rounded-xl border border-gray-200 p-3 sm:grid-cols-[10rem_1fr_1fr_auto] sm:items-start dark:border-gray-800"
            >
              <NativeSelect
                aria-label={t('services.type')}
                value={row.type}
                onChange={(e) => setRow(i, 'type', e.target.value)}
              >
                {SERVICE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`services.types.${type}` as 'services.types.CANTEEN')}
                  </option>
                ))}
              </NativeSelect>
              <div className="flex flex-col gap-1">
                <Input
                  aria-label={t('services.nameFr')}
                  placeholder={t('services.nameFr')}
                  value={row.nameFr}
                  onChange={(e) => setRow(i, 'nameFr', e.target.value)}
                  aria-invalid={errors[`${i}.nameFr`] ? true : undefined}
                  maxLength={100}
                  dir="ltr"
                  lang="fr"
                  data-testid={`service-nameFr-${i}`}
                />
                <FieldErrorText code={errors[`${i}.nameFr`]} testId={`service-nameFr-error-${i}`} />
              </div>
              <div className="flex flex-col gap-1">
                <Input
                  aria-label={t('services.nameAr')}
                  placeholder={t('services.nameAr')}
                  value={row.nameAr}
                  onChange={(e) => setRow(i, 'nameAr', e.target.value)}
                  maxLength={100}
                  dir="rtl"
                  lang="ar"
                  data-testid={`service-nameAr-${i}`}
                />
                <FieldErrorText code={errors[`${i}.nameAr`]} />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('common.delete')}
                onClick={() => removeRow(i)}
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
        {draft.rows.some((r) => !r.nameAr.trim()) && (
          <WarningCallout testId="service-ar-warning">{t('services.warnNameAr')}</WarningCallout>
        )}
      </section>

      <WizardNav mode={mode} previousHref={previousHref} pending={pending} />
    </form>
  );
}

type ServiceRow = { nameFr: string; nameAr: string };

/** Saved services: rename, (de)activate, delete (in use → deactivate). */
function ServiceList({
  tenantId,
  establishmentId,
  services,
  actions,
  locale,
}: {
  tenantId: string;
  establishmentId: string;
  services: SchoolService[];
  actions: { update: typeof updateService; remove: typeof deleteService };
  locale: string;
}) {
  const t = useTranslations('setup');
  const [edits, setEdits] = useState<Record<string, ServiceRow>>({});
  const [errorRow, setErrorRow] = useState<string | null>(null);
  const [inUse, setInUse] = useState<SchoolService | null>(null);
  const action = useSetupAction();
  const rowOf = (s: SchoolService): ServiceRow =>
    edits[s.id] ?? { nameFr: s.nameFr, nameAr: s.nameAr ?? '' };
  const dirty = (s: SchoolService) => {
    const r = rowOf(s);
    return r.nameFr !== s.nameFr || r.nameAr !== (s.nameAr ?? '');
  };
  const edit = (s: SchoolService, field: keyof ServiceRow, value: string) =>
    setEdits((e) => ({ ...e, [s.id]: { ...rowOf(s), [field]: value } }));

  function save(s: SchoolService) {
    setErrorRow(s.id);
    action.run(
      () =>
        actions.update({
          tenantId,
          establishmentId,
          schoolServiceId: s.id,
          patch: { version: s.version, ...rowOf(s) },
        }),
      {
        onSuccess: () =>
          setEdits((e) => {
            const next = { ...e };
            delete next[s.id];
            return next;
          }),
      },
    );
  }

  function setActive(s: SchoolService, active: boolean) {
    setInUse(null);
    setErrorRow(s.id);
    action.run(() =>
      actions.update({
        tenantId,
        establishmentId,
        schoolServiceId: s.id,
        patch: { version: s.version, active },
      }),
    );
  }

  function remove(s: SchoolService) {
    setErrorRow(s.id);
    action.run(
      () =>
        actions.remove({ tenantId, establishmentId, schoolServiceId: s.id, version: s.version }),
      {
        onFailure: (f) => {
          if (f.code === 'service.inUse') setInUse(s);
        },
      },
    );
  }

  return (
    <section className="flex flex-col gap-3" data-testid="service-list">
      <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
        {t('services.existingTitle')}
      </h2>
      <FormFeedback
        failure={action.failure?.code === 'service.inUse' ? null : action.failure}
        saved={action.saved}
        testId="service-list"
      />
      <ul className="flex flex-col gap-3">
        {services.map((s) => {
          const r = rowOf(s);
          const err = errorRow === s.id ? action.failure?.fieldErrors : undefined;
          return (
            <li
              key={s.id}
              data-testid="service-item"
              data-type={s.type}
              className="grid gap-3 rounded-xl border border-gray-200 p-3 sm:grid-cols-[8rem_1fr_1fr_auto] sm:items-start dark:border-gray-800"
            >
              <div className="flex flex-col gap-1 pt-2 text-sm">
                <span>{t(`services.types.${s.type}` as 'services.types.CANTEEN')}</span>
                <ActiveBadge active={s.active} />
              </div>
              <div className="flex flex-col gap-1">
                <Input
                  aria-label={`${t('services.nameFr')} — ${nameOf(s, locale)}`}
                  value={r.nameFr}
                  onChange={(e) => edit(s, 'nameFr', e.target.value)}
                  maxLength={100}
                  dir="ltr"
                  lang="fr"
                />
                <FieldErrorText code={err?.nameFr} />
              </div>
              <div className="flex flex-col gap-1">
                <Input
                  aria-label={`${t('services.nameAr')} — ${nameOf(s, locale)}`}
                  value={r.nameAr}
                  onChange={(e) => edit(s, 'nameAr', e.target.value)}
                  maxLength={100}
                  dir="rtl"
                  lang="ar"
                />
                {!s.nameAr && (
                  <span className="text-xs text-amber-700 dark:text-amber-400">
                    {t('services.warnNameAr')}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {dirty(s) && (
                  <Button type="button" size="xs" onClick={() => save(s)} disabled={action.pending}>
                    {t('common.save')}
                  </Button>
                )}
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setActive(s, !s.active)}
                  disabled={action.pending}
                  data-testid="service-toggle"
                >
                  {s.active ? t('common.deactivate') : t('common.activate')}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => remove(s)}
                  disabled={action.pending}
                  data-testid="service-delete"
                >
                  {t('common.delete')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <InUseDialog
        open={inUse !== null}
        names={inUse ? [nameOf(inUse, locale)] : []}
        pending={action.pending}
        onDeactivate={() => inUse && setActive(inUse, false)}
        onCancel={() => setInUse(null)}
      />
    </section>
  );
}
