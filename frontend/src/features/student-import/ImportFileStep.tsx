'use client';

import { FileSpreadsheetIcon, UploadIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type FormEvent, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/components/use-hydrated';
import {
  PlacementFields,
  usePlacementData,
} from '@/features/enrollment/components/PlacementFields';
import { Card } from '@/features/students/components/bits';
import { cn } from '@/lib/utils';
import { type Draft, draftOf } from './model';
import { MAX_FILE_BYTES, type StudentImportPreview } from './types';

const COLUMNS = [
  ['الاسم و اللقب', 'name'],
  ['العنوان', 'address'],
  ['الجنس', 'gender'],
  ['رقم الهاتف', 'phone'],
] as const;

const FILE_ERRORS = ['notXlsx', 'empty', 'noNameColumn', 'tooManyRows', 'tooLarge'] as const;
type FileError = (typeof FILE_ERRORS)[number];

/**
 * First step (F-109 AC-1, AC-2, AC-9): the establishment, the school's own `.xlsx` as it is, and
 * optionally one level and class for everyone. Nothing is saved here.
 */
export function ImportFileStep({
  establishments,
  onRead,
}: {
  establishments: Array<{ id: string; label: string }>;
  onRead: (draft: Draft) => void;
}) {
  const t = useTranslations('import');
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const [establishmentId, setEstablishmentId] = useState(
    establishments.length === 1 ? establishments[0].id : '',
  );
  const [place, setPlace] = useState({ levelId: '', classId: '' });
  const placement = usePlacementData(hydrated ? establishmentId : null).data;
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<FileError | 'missing' | 'failed' | 'expired' | null>(null);
  const [missingPlace, setMissingPlace] = useState(false);

  function choose(chosen: File | null | undefined) {
    if (!chosen) return;
    setFile(chosen);
    setError(
      !/\.xlsx$/i.test(chosen.name) ? 'notXlsx' : chosen.size > MAX_FILE_BYTES ? 'tooLarge' : null,
    );
  }

  function drop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    choose(e.dataTransfer.files[0]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!establishmentId) return setMissingPlace(true);
    if (!file) return setError('missing');
    if (error === 'notXlsx' || error === 'tooLarge') return;
    setPending(true);
    setError(null);
    const form = new FormData();
    form.append('establishmentId', establishmentId);
    form.append('file', file);
    try {
      const res = await fetch('/bff/student-imports/preview', { method: 'POST', body: form });
      if (res.ok) {
        const preview = (await res.json()) as StudentImportPreview;
        onRead(draftOf(preview, { establishmentId, ...place }));
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        fieldErrors?: Record<string, string>;
      } | null;
      const code = body?.fieldErrors?.file?.replace('import.', '') as FileError | undefined;
      setError(
        res.status === 401 ? 'expired' : code && FILE_ERRORS.includes(code) ? code : 'failed',
      );
    } catch {
      setError('failed');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
      <form noValidate onSubmit={submit} data-testid="import-file-form">
        <Card>
          {establishments.length > 1 ? (
            <FieldSelect
              id="import-establishment"
              label={t('file.establishment')}
              required
              value={establishmentId}
              disabled={!hydrated}
              onValueChange={(v) => {
                setEstablishmentId(v);
                setPlace({ levelId: '', classId: '' });
                setMissingPlace(false);
              }}
              placeholder={t('file.choose')}
              options={establishments.map((e) => ({ value: e.id, label: e.label }))}
              error={missingPlace ? 'validation.required' : undefined}
              data-testid="import-establishment"
            />
          ) : (
            <p className="text-sm text-gray-600 dark:text-gray-400">{establishments[0]?.label}</p>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
            className={cn(
              'flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-5 py-9 text-center text-sm',
              over
                ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/12'
                : 'border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-white/3',
            )}
          >
            <FileSpreadsheetIcon aria-hidden className="size-8 text-gray-400" />
            <p
              className="font-medium text-gray-800 dark:text-white/90"
              data-testid="import-file-name"
            >
              {file ? <bdi>{file.name}</bdi> : t('file.drop')}
            </p>
            <input
              ref={input}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              tabIndex={-1}
              aria-label={t('file.pick')}
              disabled={!hydrated}
              onChange={(e) => {
                choose(e.target.files?.[0]);
                // The same file corrected and chosen again must fire.
                e.target.value = '';
              }}
              data-testid="import-file"
            />
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={!hydrated}
              onClick={() => input.current?.click()}
              aria-describedby="import-file-help"
            >
              <UploadIcon />
              {file ? t('file.other') : t('file.pick')}
            </Button>
            <p id="import-file-help" className="text-gray-600 dark:text-gray-400">
              {t('file.help')}
            </p>
          </div>
          {error && (
            <p
              role="alert"
              data-testid="import-file-error"
              className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-400"
            >
              {t(`file.error.${error}`)}
            </p>
          )}
          {placement && placement.levels.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <PlacementFields
                idPrefix="import"
                data={placement}
                {...place}
                onChange={(levelId, classId) => setPlace({ levelId, classId })}
              />
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('file.oneClass')}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a
              href="/bff/student-imports/template"
              download
              className="inline-flex min-h-11 items-center text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
              data-testid="import-template"
            >
              {t('file.template')}
            </a>
            <Button
              type="submit"
              className="h-11 max-sm:w-full"
              disabled={!hydrated || pending}
              data-testid="import-read"
            >
              {pending ? t('file.reading') : t('file.continue')}
            </Button>
          </div>
        </Card>
      </form>
      <Card title={t('file.reads')}>
        <dl className="divide-y divide-gray-200 text-sm dark:divide-gray-800">
          {COLUMNS.map(([header, key]) => (
            <div key={key} className="grid grid-cols-2 gap-3 py-2.5">
              <dt className="font-semibold text-gray-800 dark:text-white/90">
                <bdi lang="ar" dir="rtl">
                  {header}
                </bdi>
              </dt>
              <dd className="text-gray-600 dark:text-gray-400">{t(`file.column.${key}`)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('file.ignored')}</p>
      </Card>
    </div>
  );
}
