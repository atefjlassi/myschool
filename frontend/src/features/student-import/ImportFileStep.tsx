'use client';

import { FileSpreadsheetIcon, UploadIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type DragEvent, type FormEvent, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { useHydrated } from '@/components/use-hydrated';
import {
  PlacementFields,
  usePlacementData,
} from '@/features/enrollment/components/PlacementFields';
import { cn } from '@/lib/utils';
import { type Draft, draftOf } from './model';
import { MAX_FILE_BYTES, type StudentImportPreview } from './types';

const COLUMNS = [
  ['الاسم و اللقب', 'name'],
  ['تاريخ الولادة', 'birthDate'],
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
    <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[1.5fr_1fr]">
      <form noValidate onSubmit={submit} data-testid="import-file-form">
        <Section sheet>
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
            <p className="text-muted-foreground">{establishments[0]?.label}</p>
          )}
          <Empty
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={drop}
            className={cn('border bg-muted/40', over && 'border-primary bg-accent')}
          >
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileSpreadsheetIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle className="wrap-anywhere" data-testid="import-file-name">
                {file ? <bdi>{file.name}</bdi> : t('file.drop')}
              </EmptyTitle>
              <EmptyDescription id="import-file-help">{t('file.help')}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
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
                disabled={!hydrated}
                onClick={() => input.current?.click()}
                aria-describedby="import-file-help"
              >
                <UploadIcon data-icon="inline-start" />
                {file ? t('file.other') : t('file.pick')}
              </Button>
            </EmptyContent>
          </Empty>
          {error && (
            <Notice tone="destructive" role="alert" testId="import-file-error">
              {t(`file.error.${error}`)}
            </Notice>
          )}
          {placement && placement.levels.length > 0 && (
            <div className="flex flex-col gap-2">
              <PlacementFields
                idPrefix="import"
                data={placement}
                {...place}
                onChange={(levelId, classId) => setPlace({ levelId, classId })}
              />
              <p className="text-muted-foreground">{t('file.oneClass')}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a
              href="/bff/student-imports/template"
              download
              className="inline-flex items-center text-link max-md:min-h-11"
              data-testid="import-template"
            >
              {t('file.template')}
            </a>
            <Button
              type="submit"
              className="max-sm:w-full"
              disabled={!hydrated || pending}
              data-testid="import-read"
            >
              {pending ? t('file.reading') : t('file.continue')}
            </Button>
          </div>
        </Section>
      </form>
      <Section title={t('file.reads')}>
        <dl className="divide-y">
          {COLUMNS.map(([header, key]) => (
            <div key={key} className="grid grid-cols-2 gap-3 py-2.5 first:pt-0">
              <dt className="font-medium">
                <bdi lang="ar" dir="rtl">
                  {header}
                </bdi>
              </dt>
              <dd className="text-muted-foreground">{t(`file.column.${key}`)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground">{t('file.ignored')}</p>
      </Section>
    </div>
  );
}
