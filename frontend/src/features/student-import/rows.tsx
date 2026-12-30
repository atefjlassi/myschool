'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatPhone, normalizePhone } from '@/features/students/phone';
import { cn } from '@/lib/utils';
import { type Draft, knownFamilyOf, needsCheck, problemsOf, type Row } from './model';

/** Arabic text of the file inside a page in either language. */
export function Ar({ children, className }: { children: string; className?: string }) {
  return (
    <bdi lang="ar" dir="rtl" className={className}>
      {children}
    </bdi>
  );
}

const fullName = (r: Row) => [r.firstName, r.lastName].filter(Boolean).join(' ');

/**
 * A field of a line. It keeps what is typed and hands it over when it loses the focus: 3000 lines are
 * not computed again at each key.
 */
function Cell({
  label,
  value,
  onCommit,
  arabic = false,
  marked = false,
  invalid = false,
  inputMode = 'tel',
  placeholder,
  testId,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  arabic?: boolean;
  /** To look at, without being wrong. */
  marked?: boolean;
  invalid?: boolean;
  /** Keyboard of a phone, for a field that is not Arabic. */
  inputMode?: 'tel' | 'text';
  placeholder?: string;
  testId: string;
}) {
  const id = useId();
  const [typed, setTyped] = useState(value);
  const [given, setGiven] = useState(value);
  if (given !== value) {
    setGiven(value);
    setTyped(value);
  }
  const commit = () => typed !== value && onCommit(typed);
  return (
    <Field data-invalid={invalid || undefined} className="min-w-0">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
        dir={arabic ? 'rtl' : 'ltr'}
        lang={arabic ? 'ar' : undefined}
        inputMode={arabic ? undefined : inputMode}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        className={cn(marked && !invalid && 'border-warning-border bg-warning-ground')}
        data-testid={testId}
      />
    </Field>
  );
}

/** Phone as people write it here: 22 456 781. */
const shownPhone = (value: string) => {
  const e164 = normalizePhone(value);
  return e164 ? formatPhone(e164).replace('+216 ', '') : value;
};

/** A line with its corrections: name in three parts, phones, duplicate, left out or not. */
export function CheckRow({
  row,
  errors,
  onPatch,
  onPhone,
}: {
  row: Row;
  /** Codes of the server for this line. */
  errors: string[];
  onPatch: (changes: Partial<Row>) => void;
  onPhone: (phone: string) => void;
}) {
  const t = useTranslations('import');
  const problems = problemsOf(row);
  const known = knownFamilyOf(row);
  const name = fullName(row) || row.original;
  return (
    <li
      data-testid="import-row"
      data-row={row.number}
      className={cn('flex flex-col gap-4 p-4', row.excluded && 'opacity-60')}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-muted-foreground">
          {t('row.line', { n: row.number })} · <Ar>{row.original}</Ar>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {row.gender && <span>{t(`gender.${row.gender}`)}</span>}
          {row.address && <Ar className="text-muted-foreground">{row.address}</Ar>}
          {known && <Badge variant="success">{t('row.known')}</Badge>}
          {!needsCheck(row) && !row.excluded && (
            <Badge variant="success" data-testid="row-ok">
              {t('row.ok')}
            </Badge>
          )}
        </span>
      </div>
      {!row.excluded && (
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Cell
            label={t('row.firstName')}
            value={row.firstName}
            onCommit={(firstName) => onPatch({ firstName, uncertain: false })}
            arabic
            marked={row.uncertain}
            invalid={problems.includes('name') && !row.firstName.trim()}
            testId="row-first"
          />
          <Cell
            label={t('row.father')}
            value={row.father}
            onCommit={(father) => onPatch({ father, uncertain: false })}
            arabic
            marked={row.uncertain}
            invalid={problems.includes('father')}
            testId="row-father"
          />
          <Cell
            label={t('row.lastName')}
            value={row.lastName}
            onCommit={(lastName) => onPatch({ lastName, uncertain: false })}
            arabic
            marked={row.uncertain}
            invalid={problems.includes('name') && !row.lastName.trim()}
            testId="row-last"
          />
          <Cell
            label={t('row.birthDate')}
            value={row.birthDate ?? ''}
            onCommit={(birthDate) => onPatch({ birthDate })}
            invalid={problems.includes('birthDate')}
            inputMode="text"
            placeholder={t('row.birthDateFormat')}
            testId="row-birth-date"
          />
          <Cell
            label={t('row.phone')}
            value={shownPhone(row.phone)}
            onCommit={onPhone}
            invalid={problems.includes('phone')}
            testId="row-phone"
          />
          <Cell
            label={t('row.secondPhone')}
            value={shownPhone(row.secondPhone)}
            onCommit={(secondPhone) => onPatch({ secondPhone })}
            invalid={problems.includes('secondPhone')}
            testId="row-second-phone"
          />
        </div>
      )}
      {!row.excluded && (problems.length > 0 || errors.length > 0) && (
        <ul className="flex flex-col gap-0.5 text-destructive" role="alert">
          {problems.map((p) => (
            <li key={p} data-testid={`row-problem-${p}`}>
              {t(`problem.${p}`)}
            </li>
          ))}
          {errors.includes('guardian.phoneInUse') && (
            <li data-testid="row-phone-in-use">{t('problem.phoneInUse')}</li>
          )}
          {errors.some(
            (code) => code !== 'guardian.phoneInUse' && code !== 'student.possibleDuplicate',
          ) &&
            problems.length === 0 && <li>{t('problem.server')}</li>}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {row.duplicate && !row.excluded && (
          <ChoiceLabel look="plain" className="text-warning">
            <Checkbox
              checked={row.duplicateOk}
              onCheckedChange={(duplicateOk) => onPatch({ duplicateOk })}
              data-testid="row-duplicate"
            />
            {t('row.duplicate')}
          </ChoiceLabel>
        )}
        {row.uncertain && !row.excluded && problems.length === 0 && (
          <Button
            variant="outline"
            size="sm"
            aria-label={t('row.rightFor', { name })}
            onClick={() => onPatch({ uncertain: false })}
            data-testid="row-right"
          >
            {t('row.right')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          aria-label={row.excluded ? t('row.includeFor', { name }) : t('row.excludeFor', { name })}
          onClick={() => onPatch({ excluded: !row.excluded })}
          data-testid="row-exclude"
        >
          {row.excluded ? t('row.include') : t('row.exclude')}
        </Button>
      </div>
    </li>
  );
}

/** A student without a phone: type it, or join the family of a row with the same father. */
export function PhoneRow({
  row,
  suggestion,
  onPatch,
  onPhone,
}: {
  row: Row;
  suggestion: Row | null;
  onPatch: (changes: Partial<Row>) => void;
  onPhone: (phone: string) => void;
}) {
  const t = useTranslations('import');
  return (
    <li
      data-testid="import-phone-row"
      className="grid items-center gap-3 p-4 sm:grid-cols-[1.4fr_10rem_1.6fr]"
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <Ar className="self-start font-medium">{fullName(row)}</Ar>
        <span className="text-muted-foreground">
          {t('row.line', { n: row.number })} · {t('row.father')} : <Ar>{row.father || '—'}</Ar>
        </span>
      </span>
      <Cell
        label={t('row.phone')}
        value={shownPhone(row.phone)}
        onCommit={onPhone}
        invalid={problemsOf(row).includes('phone')}
        testId="phone-input"
      />
      <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
        {row.joined !== null ? (
          <>
            {t('row.joined', { n: row.joined })}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onPatch({ joined: null })}
              data-testid="row-unjoin"
            >
              {t('row.separate')}
            </Button>
          </>
        ) : suggestion ? (
          <>
            <span>
              {t('row.sameFather', { n: suggestion.number })} <Ar>{fullName(suggestion)}</Ar>
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onPatch({ joined: suggestion.number })}
              data-testid="row-join"
            >
              {t('row.join')}
            </Button>
          </>
        ) : null}
      </span>
    </li>
  );
}

/** A line that is not a student, with the way back. */
export function IgnoredRow({
  line,
  onTakeBack,
}: {
  line: Draft['ignored'][number];
  onTakeBack: () => void;
}) {
  const t = useTranslations('import');
  return (
    <li
      data-testid="import-ignored-row"
      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
    >
      <span>
        <span className="text-muted-foreground">{t('row.line', { n: line.number })}</span> ·{' '}
        <bdi>{line.text}</bdi>
      </span>
      <Button variant="ghost" size="sm" onClick={onTakeBack} data-testid="row-take-back">
        {t('row.isStudent')}
      </Button>
    </li>
  );
}
