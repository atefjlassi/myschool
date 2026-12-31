'use client';

import { DownloadIcon, FileSpreadsheetIcon, UploadIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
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
import { monthName } from '@/features/fees/plan';
import { addMonths } from '@/features/fees/student';
import { MAX_FILE_BYTES } from '@/features/student-import/types';
import { cn } from '@/lib/utils';
import { type Draft, draftOf } from '../draft';
import type { FilePreview } from '../types';

const REFUSED = [
  'notXlsx',
  'empty',
  'tooManyRows',
  'tooLarge',
  'notTheFile',
  'otherStart',
] as const;
type FileError = (typeof REFUSED)[number] | 'missing' | 'failed' | 'expired';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** First step: the file with the students to download, then the same file filled in (AC-23, AC-31). */
export function FileStep({
  establishmentId,
  yearStart,
  firstMonth,
  classes,
  onRead,
}: {
  establishmentId: string;
  yearStart: string;
  firstMonth: string;
  classes: ReadonlyArray<{ id: string; name: string }>;
  onRead: (draft: Draft) => void;
}) {
  const t = useTranslations('openingBalances');
  const locale = useLocale();
  const hydrated = useHydrated();
  const input = useRef<HTMLInputElement>(null);
  const [classId, setClassId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<'failed' | 'expired' | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<FileError | null>(null);
  const start = monthName(firstMonth, locale);

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await fetch('/bff/opening-balance-files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          establishmentId,
          schoolClassId: classId || null,
          language: locale === 'ar' ? 'AR' : 'FR',
        }),
      });
      if (!res.ok) return setDownloadError(res.status === 401 ? 'expired' : 'failed');
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'soldes-ouverture.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setDownloadError('failed');
    } finally {
      setDownloading(false);
    }
  }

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

  async function read(e: FormEvent) {
    e.preventDefault();
    if (!file) return setError('missing');
    if (error === 'notXlsx' || error === 'tooLarge') return;
    setReading(true);
    setError(null);
    const form = new FormData();
    form.append('establishmentId', establishmentId);
    form.append('file', file);
    try {
      const res = await fetch('/bff/opening-balance-file-previews', { method: 'POST', body: form });
      if (res.ok) {
        onRead(draftOf((await res.json()) as FilePreview, establishmentId));
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        fieldErrors?: Record<string, string>;
      } | null;
      const code = body?.fieldErrors?.file?.split('.')[1];
      setError(
        res.status === 401 ? 'expired' : (REFUSED.find((refused) => refused === code) ?? 'failed'),
      );
    } catch {
      setError('failed');
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Section sheet title={t('file.download.title')}>
        <p>
          {yearStart < firstMonth
            ? t('file.download.body', {
                from: monthName(yearStart, locale),
                to: monthName(addMonths(firstMonth, -1), locale),
              })
            : t('file.download.noMonth')}
        </p>
        <FieldSelect
          id="opening-file-class"
          label={t('file.download.who')}
          value={classId}
          disabled={!hydrated || downloading}
          onValueChange={setClassId}
          placeholder={t('file.download.all')}
          options={classes.map((c) => ({ value: c.id, label: c.name }))}
          data-testid="opening-file-class"
        />
        <Button
          type="button"
          className="self-start max-sm:w-full"
          disabled={!hydrated || downloading}
          onClick={() => void download()}
          data-testid="opening-download"
        >
          <DownloadIcon data-icon="inline-start" />
          {downloading ? t('file.download.pending') : t('file.download.do')}
        </Button>
        {downloadError && (
          <Notice tone="destructive" role="alert" testId="opening-download-error">
            {t(`file.error.${downloadError}`)}
          </Notice>
        )}
        <ul className="flex list-disc flex-col gap-1 ps-5 text-muted-foreground">
          <li>{t('file.download.services')}</li>
          <li>{t('file.download.cheques')}</li>
          <li>{t('file.download.privacy')}</li>
        </ul>
      </Section>

      <form noValidate onSubmit={read} data-testid="opening-file-form">
        <Section sheet title={t('file.send.title')}>
          {error && (
            <Notice tone="destructive" role="alert" testId="opening-file-error">
              {t(`file.error.${error}`, { month: start })}
            </Notice>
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
              <EmptyTitle className="wrap-anywhere" data-testid="opening-file-name">
                {file ? <bdi>{file.name}</bdi> : t('file.send.drop')}
              </EmptyTitle>
              <EmptyDescription id="opening-file-help">{t('file.send.help')}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <input
                ref={input}
                type="file"
                accept={`.xlsx,${XLSX}`}
                className="sr-only"
                tabIndex={-1}
                aria-label={t('file.send.pick')}
                disabled={!hydrated}
                onChange={(e) => {
                  choose(e.target.files?.[0]);
                  // The same file corrected and chosen again must fire.
                  e.target.value = '';
                }}
                data-testid="opening-file"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!hydrated || reading}
                onClick={() => input.current?.click()}
                aria-describedby="opening-file-help"
              >
                <UploadIcon data-icon="inline-start" />
                {file ? t('file.send.other') : t('file.send.pick')}
              </Button>
            </EmptyContent>
          </Empty>
          <p className="text-muted-foreground">{t('file.send.nothingSaved')}</p>
          <Button
            type="submit"
            className="self-start max-sm:w-full"
            disabled={!hydrated || reading}
            data-testid="opening-read"
          >
            {reading ? t('file.send.pending') : t('file.send.go')}
          </Button>
        </Section>
      </form>
    </div>
  );
}
