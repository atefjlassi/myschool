'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { Button } from '@/components/ui/button';
import type { updateStudentNumbering } from '../actions';
import { formatMatricule, PREFIX_PATTERN } from '../schemas';
import type { StudentNumbering } from '../types';
import { useStudentAction } from '../use-student-action';
import { Card } from './bits';

const WIDTHS = [4, 5, 6, 7, 8];

/**
 * Paramètres → Matricules (design §3.8, AC-25…AC-27): prefix (upper-cased, ≤ 6) and width, with
 * a live preview of the next matricules. The width is a minimum: bigger numbers grow. Suspended:
 * read-only fields, no save button.
 */
export function MatriculeSettingsForm({
  tenantId,
  numbering,
  readOnly,
  action,
}: {
  tenantId: string;
  numbering: StudentNumbering;
  readOnly: boolean;
  action: typeof updateStudentNumbering;
}) {
  const t = useTranslations('students');
  const [prefix, setPrefix] = useState(numbering.prefix);
  const [width, setWidth] = useState(String(numbering.width));
  const [saved, setSaved] = useState(false);
  const save = useStudentAction();
  const valid = PREFIX_PATTERN.test(prefix);
  const n = Number(width);
  // Never a client-computed "next" number (it may be taken): the server's `nextMatricule` while
  // prefix and width are unchanged; otherwise only the format, applied to the server's number.
  const unchanged = prefix === numbering.prefix && n === numbering.width;
  const serverNumber = serverNumberOf(numbering);
  const errors = save.failure?.fieldErrors ?? {};
  const prefixError = !valid ? 'studentNumbering.prefixFormat' : errors.prefix;

  return (
    <Card title={t('mat.title')} testId="matricule-settings">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('mat.intro')}</p>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid || readOnly) return;
          setSaved(false);
          save.run(() => action({ tenantId, version: numbering.version, prefix, width: n }), {
            onSuccess: () => setSaved(true),
          });
        }}
      >
        <FormFeedback failure={save.failure} saved={saved} testId="matricules" />
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldText
            id="mat-prefix"
            label={t('mat.prefix')}
            optional
            dir="ltr"
            className="text-start uppercase"
            value={prefix}
            readOnly={readOnly}
            maxLength={6}
            onValueChange={(v) => {
              setSaved(false);
              setPrefix(v.toUpperCase());
            }}
            hint={t('mat.prefixHelp')}
            error={prefixError}
            data-testid="mat-prefix"
          />
          <FieldSelect
            id="mat-width"
            label={t('mat.width')}
            value={width}
            disabled={readOnly}
            onValueChange={(v) => {
              setSaved(false);
              setWidth(v);
            }}
            options={WIDTHS.map((w) => ({ value: String(w), label: String(w) }))}
            hint={t('mat.widthHelp')}
            data-testid="mat-width"
          />
        </div>
        <div
          aria-live="polite"
          data-testid="mat-preview"
          className="flex flex-col gap-1 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200"
        >
          <span>{t('mat.preview')}</span>
          <bdi
            dir="ltr"
            className="text-title-sm font-semibold tabular-nums"
            data-testid="mat-next"
          >
            {!valid
              ? '—'
              : unchanged
                ? numbering.nextMatricule
                : formatMatricule(prefix, n, serverNumber)}
          </bdi>
          {valid && !unchanged && <span data-testid="mat-format-note">{t('mat.formatOnly')}</span>}
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('mat.existing')}</p>
        {!readOnly && (
          <Button
            type="submit"
            className="self-start"
            disabled={save.pending}
            data-testid="mat-save"
          >
            {save.pending ? t('common.saving') : t('common.save')}
          </Button>
        )}
      </form>
    </Card>
  );
}

/** The number inside the server's `nextMatricule` (the first free one), without its prefix. */
function serverNumberOf(numbering: StudentNumbering): number {
  const digits = numbering.nextMatricule.slice(numbering.prefix.length);
  return /^\d+$/.test(digits) ? Number(digits) : numbering.nextNumber;
}
