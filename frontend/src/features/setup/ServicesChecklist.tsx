'use client';

import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useMemo, useState } from 'react';
import { FieldErrorText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { WarningCallout } from '@/components/WarningCallout';
import type { saveServices } from './actions';
import type { ServiceValues } from './schemas';
import {
  type ActionFailure,
  type SchoolService,
  type SchoolServiceType,
  SUGGESTED_SERVICE_TYPES,
} from './types';
import { useSetupAction } from './use-setup-action';
import { WizardNav } from './WizardNav';

type Draft = {
  /** Ticks changed by the user, by service id or suggested type. */
  ticks: Record<string, boolean>;
  custom: ServiceValues[];
};
type Row = {
  /** Service id, or the suggested type while it is not saved. */
  key: string;
  type: SchoolServiceType;
  on: boolean;
  names: { nameFr: string; nameAr?: string | null };
};
const EMPTY: Draft = { ticks: {}, custom: [] };

/**
 * Step 6: tick what the establishment offers. A ticked suggestion is created with its FR and AR
 * names, an unticked saved service is deactivated (names and details are edited in Settings);
 * nothing ticked is allowed.
 */
export function ServicesChecklist({
  tenantId,
  establishmentId,
  services,
  previousHref,
  action,
}: {
  tenantId: string;
  establishmentId: string;
  services: SchoolService[];
  previousHref?: string | null;
  action: typeof saveServices;
}) {
  const t = useTranslations('setup');
  const locale = useLocale();
  const [draft, setDraft, clearDraft] = useFormDraft<Draft>(
    draftKey(tenantId, 'service-ticks', establishmentId),
    EMPTY,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { pending, failure, saved, run } = useSetupAction();

  const suggestions = useMemo(
    () => SUGGESTED_SERVICE_TYPES.filter((type) => !services.some((s) => s.type === type)),
    [services],
  );
  const suggested = (type: SchoolServiceType) => ({
    nameFr: t(`services.suggestions.${type}.nameFr` as 'services.suggestions.CANTEEN.nameFr'),
    nameAr: t(`services.suggestions.${type}.nameAr` as 'services.suggestions.CANTEEN.nameAr'),
  });
  // Suggested types first and in their order, whether saved or not; then the other services.
  const savedRow = (s: SchoolService): Row => ({ key: s.id, type: s.type, on: s.active, names: s });
  const rows = [
    ...SUGGESTED_SERVICE_TYPES.flatMap((type): Row[] => {
      const own = services.filter((s) => s.type === type);
      return own.length > 0
        ? own.map(savedRow)
        : [{ key: type, type, on: false, names: suggested(type) }];
    }),
    ...services.filter((s) => !SUGGESTED_SERVICE_TYPES.includes(s.type)).map(savedRow),
  ].map((row) => ({ ...row, on: draft.ticks[row.key] ?? row.on }));

  const setCustom = (index: number, field: 'nameFr' | 'nameAr', value: string) =>
    setDraft((d) => ({
      ...d,
      custom: d.custom.map((r, i) => (i === index ? { ...r, [field]: value } : r)),
    }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    const ticked = suggestions.filter((type) => draft.ticks[type]);
    const created: ServiceValues[] = [
      ...ticked.map((type) => ({ type, ...suggested(type) })),
      ...draft.custom,
    ];
    const changes = services
      .filter((s) => (draft.ticks[s.id] ?? s.active) !== s.active)
      .map((s) => ({ id: s.id, version: s.version, active: !s.active }));
    run(
      () => action({ tenantId, mode: 'wizard', establishmentId, rows: created, active: changes }),
      {
        onSuccess: clearDraft,
        onFailure: (f) => {
          // Rows are created in order: drop the custom ones already saved, keep the errors aligned.
          const done = (f as ActionFailure & { created?: number }).created ?? 0;
          const savedCustom = Math.max(0, done - ticked.length);
          if (savedCustom > 0) {
            setDraft((d) => ({ ...d, custom: d.custom.slice(savedCustom) }));
          }
          const next: Record<string, string> = {};
          for (const [field, code] of Object.entries(f.fieldErrors ?? {})) {
            const m = /^services\[(\d+)\]\.(\w+)$/.exec(field);
            if (m) next[`${Number(m[1]) - ticked.length - savedCustom}.${m[2]}`] = code;
          }
          setErrors(next);
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate data-testid="services-form" className="flex flex-col gap-6">
      <FormFeedback failure={failure} saved={saved} testId="services" />
      <ul className="grid gap-3 sm:grid-cols-2">
        {rows.map((row) => (
          <li key={row.key}>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 has-data-checked:border-primary has-data-checked:bg-accent">
              <Checkbox
                checked={row.on}
                onCheckedChange={(checked) =>
                  setDraft((d) => ({ ...d, ticks: { ...d.ticks, [row.key]: checked } }))
                }
                data-testid={`service-check-${row.type}`}
              />
              <span className="flex min-w-0 flex-col">
                <span className="font-medium">
                  {locale === 'ar' && row.names.nameAr ? row.names.nameAr : row.names.nameFr}
                </span>
                {row.names.nameAr && (
                  <span
                    lang={locale === 'ar' ? 'fr' : 'ar'}
                    className="text-start text-sm text-muted-foreground"
                  >
                    <bdi>{locale === 'ar' ? row.names.nameFr : row.names.nameAr}</bdi>
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>

      {draft.custom.length > 0 && (
        <ul className="flex flex-col gap-3">
          {draft.custom.map((row, i) => (
            <li
              key={i}
              data-testid="service-custom-row"
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
            >
              <Field data-invalid={errors[`${i}.nameFr`] ? true : undefined}>
                <Input
                  aria-label={t('services.nameFr')}
                  placeholder={t('services.nameFr')}
                  value={row.nameFr}
                  onChange={(e) => setCustom(i, 'nameFr', e.target.value)}
                  aria-invalid={errors[`${i}.nameFr`] ? true : undefined}
                  maxLength={100}
                  dir="ltr"
                  lang="fr"
                  data-testid={`service-nameFr-${i}`}
                />
                <FieldErrorText code={errors[`${i}.nameFr`]} testId={`service-nameFr-error-${i}`} />
              </Field>
              <Field data-invalid={errors[`${i}.nameAr`] ? true : undefined}>
                <Input
                  aria-label={t('services.nameAr')}
                  placeholder={t('services.nameAr')}
                  value={row.nameAr}
                  onChange={(e) => setCustom(i, 'nameAr', e.target.value)}
                  aria-invalid={errors[`${i}.nameAr`] ? true : undefined}
                  maxLength={100}
                  dir="rtl"
                  lang="ar"
                  data-testid={`service-nameAr-${i}`}
                />
                <FieldErrorText code={errors[`${i}.nameAr`]} />
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t('common.delete')}
                onClick={() =>
                  setDraft((d) => ({ ...d, custom: d.custom.filter((_, n) => n !== i) }))
                }
              >
                <Trash2Icon />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() =>
          setDraft((d) => ({
            ...d,
            custom: [...d.custom, { type: 'OTHER', nameFr: '', nameAr: '' }],
          }))
        }
        data-testid="service-custom"
      >
        <PlusIcon data-icon="inline-start" />
        {t('services.addOther')}
      </Button>
      {draft.custom.some((r) => r.nameFr.trim() && !r.nameAr.trim()) && (
        <WarningCallout testId="service-ar-warning">{t('services.warnNameAr')}</WarningCallout>
      )}
      <p className="text-sm text-muted-foreground">{t('services.pricesLater')}</p>

      <WizardNav mode="wizard" previousHref={previousHref} pending={pending} />
    </form>
  );
}
