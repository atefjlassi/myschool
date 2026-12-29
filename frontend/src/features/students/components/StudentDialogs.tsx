'use client';

import { ResultToast } from '@/components/ResultToast';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { RequiredLegend, RequiredMark } from '@/components/RequiredLegend';
import { WarningCallout } from '@/components/WarningCallout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  isOverCapacity,
  PlacementFields,
  usePlacementData,
} from '@/features/enrollment/components/PlacementFields';
import {
  ArchiveEffect,
  MoveEffect,
  type MoveTarget,
} from '@/features/fees/components/DialogEffects';
import { DECIDE_LATER, paidBlocked, paidInput } from '@/features/fees/components/PaidMonths';
import type { PaidInstallmentsChoice } from '@/features/fees/types';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { todayInTunis } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { familyLastName, nameGaps } from '../names';
import { NOTES_MAX } from '../schemas';
import type {
  ActionFailure,
  DocumentGap,
  FamilyListItem,
  RunningFees,
  StudentDetail,
} from '../types';
import { ARCHIVE_REASONS, GENDERS } from '../types';
import { MatriculeText, PersonName, PhoneText } from './bits';
import { NamePairs, useFieldMessage } from './form-bits';
import { IncompleteCallout } from './IncompleteCallout';
import { Notice } from '@/components/Notice';

/** Form values of the edit dialog (strings, as typed). */
export function editValuesOf(s: StudentDetail): Record<string, string> {
  return {
    lastNameFr: s.lastNameFr ?? '',
    firstNameFr: s.firstNameFr ?? '',
    lastNameAr: s.lastNameAr ?? '',
    firstNameAr: s.firstNameAr ?? '',
    birthDate: s.birthDate ?? '',
    gender: s.gender ?? '',
    notes: s.notes ?? '',
    matricule: s.matricule,
  };
}

function FailureAlert({ failure, testId }: { failure: ActionFailure | null; testId: string }) {
  const t = useTranslations('students');
  if (!failure) return null;
  const hasFields = !!failure.fieldErrors && Object.keys(failure.fieldErrors).length > 0;
  if (failure.code) {
    return <ActionErrorMessage code={failure.code} trigger={failure} testId={`${testId}-error`} />;
  }
  if (!hasFields) return null;
  return (
    <ResultToast
      tone="destructive"
      text={t('common.fixErrors')}
      trigger={failure}
      testId={`${testId}-field-errors`}
    />
  );
}

// ------------------------------------------------------------------ edit (AC-21, Q7, Q15)

export function EditStudentDialog({
  open,
  student,
  canEditMatricule,
  pending,
  failure,
  onSubmit,
  onReload,
  onClose,
}: {
  open: boolean;
  student: StudentDetail;
  canEditMatricule: boolean;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (values: Record<string, string>) => void;
  onReload: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const [values, setValues] = useState(() => editValuesOf(student));
  const conflict = failure?.code === 'resource.conflict';
  const errors = failure?.fieldErrors ?? {};
  const set = (field: string, value: string) => setValues((v) => ({ ...v, [field]: value }));
  const gaps: DocumentGap[] = [...nameGaps(values)];
  if (!values.birthDate) gaps.push('BIRTH_DATE');
  if (!values.gender) gaps.push('GENDER');

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-2xl', SHEET_CONTENT)}
        data-testid="edit-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('edit.title')}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (conflict) {
              onReload();
              return;
            }
            onSubmit(values);
          }}
        >
          {canEditMatricule && <RequiredLegend />}
          <FailureAlert failure={failure} testId="edit" />
          <p className="text-sm text-muted-foreground">{t('f.namesHelp')}</p>
          <NamePairs
            idPrefix="e"
            values={{
              lastNameFr: values.lastNameFr,
              firstNameFr: values.firstNameFr,
              lastNameAr: values.lastNameAr,
              firstNameAr: values.firstNameAr,
            }}
            onChange={set}
            errors={errors}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldText
              id="e-birthDate"
              type="date"
              dir="ltr"
              className="text-start"
              label={t('f.birthDate')}
              optional
              value={values.birthDate}
              onValueChange={(v) => set('birthDate', v)}
              error={errors.birthDate}
            />
            <FieldSelect
              id="e-gender"
              label={t('f.gender')}
              optional
              value={values.gender}
              onValueChange={(v) => set('gender', v)}
              placeholder={t('common.choose')}
              options={GENDERS.map((g) => ({ value: g, label: t(`gender.${g}`) }))}
            />
            {canEditMatricule ? (
              <FieldText
                id="e-matricule"
                label={t('f.matricule')}
                required
                dir="ltr"
                className="text-start"
                value={values.matricule}
                onValueChange={(v) => set('matricule', v)}
                hint={t('f.matriculeHelp')}
                error={errors.matricule}
                maxLength={20}
                data-testid="e-matricule"
              />
            ) : (
              <div className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">{t('f.matricule')}</span>
                <MatriculeText value={student.matricule} />
                <span className="text-muted-foreground">{t('f.matriculeLocked')}</span>
              </div>
            )}
          </div>
          <FieldTextarea
            id="e-notes"
            label={t('f.notes')}
            optional
            value={values.notes}
            onValueChange={(v) => set('notes', v)}
            hint={t('f.notesHelp')}
            maxLength={NOTES_MAX}
            error={errors.notes}
          />
          <IncompleteCallout groups={[{ who: 'student', gaps }]} testId="edit-incomplete" />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            {conflict ? (
              <Button type="button" onClick={onReload} data-testid="edit-reload">
                {t('edit.reload')}
              </Button>
            ) : (
              <Button type="submit" disabled={pending} data-testid="edit-save">
                {pending ? t('common.saving') : t('common.save')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ archive (AC-22, Q6)

export function ArchiveDialog({
  open,
  name,
  runningFees = null,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  open: boolean;
  name: string;
  /** Whose fees stop (F-104 AC-37). */
  runningFees?: (RunningFees & { studentId: string }) | null;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (values: {
    archivedOn: string;
    reason: string;
    paidInstallmentsChoice?: PaidInstallmentsChoice;
  }) => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const message = useFieldMessage();
  const [archivedOn, setArchivedOn] = useState(() => todayInTunis());
  const [reason, setReason] = useState('');
  const [paid, setPaid] = useState(DECIDE_LATER);
  const errors = failure?.fieldErrors ?? {};
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={cn('max-h-[90dvh] overflow-y-auto', SHEET_CONTENT)}
        data-testid="archive-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('archive.title', { name })}</DialogTitle>
          <DialogDescription>{t('archive.body')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit({ archivedOn, reason, ...paidInput(paid) });
          }}
        >
          <RequiredLegend />
          <FailureAlert failure={failure?.fieldErrors ? { ok: false } : failure} testId="archive" />
          <Field data-invalid={errors.archivedOn ? true : undefined}>
            <FieldLabel htmlFor="archive-date">
              {t('archive.date')}
              <RequiredMark />
            </FieldLabel>
            <Input
              id="archive-date"
              type="date"
              dir="ltr"
              className="text-start"
              max={todayInTunis()}
              value={archivedOn}
              onChange={(e) => setArchivedOn(e.target.value)}
              aria-required
              aria-invalid={errors.archivedOn ? true : undefined}
              aria-describedby={errors.archivedOn ? 'archive-date-error' : undefined}
              data-testid="archive-date"
            />
            {errors.archivedOn && (
              <FieldError role={undefined} id="archive-date-error" data-testid="archive-date-error">
                {message('archivedOn', errors.archivedOn)}
              </FieldError>
            )}
          </Field>
          <FieldSet
            className="gap-2"
            aria-describedby={errors.reason ? 'archive-reason-error' : undefined}
          >
            <FieldLegend variant="label" id="archive-reason-label">
              {t('archive.reason')} <RequiredMark />
            </FieldLegend>
            <RadioGroup
              name="archive-reason"
              aria-labelledby="archive-reason-label"
              value={reason}
              onValueChange={(value) => setReason(value as typeof reason)}
              required
              className="gap-0"
            >
              {ARCHIVE_REASONS.map((r) => (
                <label
                  key={r}
                  className="relative flex min-h-8 items-center gap-2 text-sm max-md:min-h-11"
                >
                  <RadioGroupItem
                    value={r}
                    aria-invalid={errors.reason ? true : undefined}
                    data-testid={`archive-reason-${r}`}
                  />
                  {t(`reason.${r}`)}
                </label>
              ))}
            </RadioGroup>
            {errors.reason && (
              <FieldError
                role={undefined}
                id="archive-reason-error"
                data-testid="archive-reason-error"
              >
                {message('reason', errors.reason)}
              </FieldError>
            )}
          </FieldSet>
          {runningFees && (
            <ArchiveEffect
              running={runningFees}
              date={archivedOn}
              paid={{ value: paid, onChange: setPaid }}
            />
          )}
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || paidBlocked(paid)}
              data-testid="archive-confirm"
            >
              {pending ? t('common.saving') : t('action.archive')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ move (AC-12, G7)

type FamilyOption = Pick<FamilyListItem, 'id' | 'primaryGuardian' | 'activeStudentCount'>;

export function MoveFamilyDialog({
  open,
  name,
  currentFamilyId,
  currentFamilyName,
  lastOfFamily,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  open: boolean;
  name: string;
  currentFamilyId: string;
  currentFamilyName: string;
  lastOfFamily: boolean;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (targetFamilyId: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const message = useFieldMessage();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<FamilyOption[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [picked, setPicked] = useState('');
  const [missingPick, setMissingPick] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    const id = ++seq.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch('/bff/families', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: query }),
        });
        const body = res.ok ? ((await res.json()) as { content: FamilyOption[] }) : { content: [] };
        if (id === seq.current) {
          setSessionExpired(res.status === 401);
          setResults(res.status === 401 ? null : body.content);
        }
      } catch {
        if (id === seq.current) setResults([]);
      } finally {
        if (id === seq.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const fieldError = failure?.fieldErrors?.targetFamilyId;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-2xl', SHEET_CONTENT)}
        data-testid="move-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('move.title', { name })}</DialogTitle>
          <DialogDescription>{t('move.body')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!picked) {
              setMissingPick(true);
              return;
            }
            onSubmit(picked);
          }}
        >
          <p className="text-sm">
            {t('move.current')} : <strong>{currentFamilyName}</strong>
          </p>
          {lastOfFamily && (
            <WarningCallout testId="move-empty-left">
              {t('move.emptyLeft', { family: currentFamilyName })}
            </WarningCallout>
          )}
          <FailureAlert failure={fieldError ? null : failure} testId="move" />
          <Field>
            <FieldLabel htmlFor="move-search">{t('move.search')}</FieldLabel>
            <Input
              id="move-search"
              type="search"
              dir="auto"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('move.searchPh')}
              data-testid="move-search"
            />
          </Field>
          <div aria-live="polite" className="flex flex-col gap-2">
            {searching && <p className="text-sm text-muted-foreground">{t('move.searching')}</p>}
            {!searching && sessionExpired && (
              <FieldError data-testid="move-session-expired">
                {t('common.sessionExpired')}
              </FieldError>
            )}
            {!searching && results !== null && q.trim().length >= 2 && results.length === 0 && (
              <p className="text-sm text-muted-foreground" data-testid="move-no-match">
                {t('move.noMatch')}
              </p>
            )}
            {q.trim().length >= 2 && results !== null && results.length > 0 && (
              <RadioGroup
                name="move-target"
                aria-label={t('move.search')}
                value={picked}
                onValueChange={(value) => {
                  setPicked(value as string);
                  setMissingPick(false);
                }}
              >
                {results.map((f) => {
                  const current = f.id === currentFamilyId;
                  return (
                    <label
                      key={f.id}
                      data-testid="move-option"
                      className="relative flex min-h-11 items-start gap-3 rounded-lg border p-3 text-sm has-data-checked:border-primary has-data-checked:bg-accent has-data-disabled:opacity-50"
                    >
                      <RadioGroupItem value={f.id} disabled={current} className="mt-0.5" />
                      <span className="flex flex-col gap-0.5">
                        <strong>
                          {t('familyName', { name: familyLastName(f.primaryGuardian, locale) })}
                          {current && ` · ${t('move.current')}`}
                        </strong>
                        <PersonName names={f.primaryGuardian} />
                        <PhoneText phone={f.primaryGuardian.phone} />
                        <span className="text-muted-foreground">
                          {t('move.children', { n: f.activeStudentCount })}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </RadioGroup>
            )}
            {(missingPick || fieldError) && (
              <FieldError role={undefined} data-testid="move-pick-error">
                {fieldError ? message('targetFamilyId', fieldError) : t('move.pick')}
              </FieldError>
            )}
          </div>
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="move-confirm">
              {pending ? t('common.saving') : t('move.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ establishment (AC-24)

export function ChangeEstablishmentDialog({
  open,
  name,
  options,
  runningFees = null,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  open: boolean;
  name: string;
  options: Array<{ id: string; label: string }>;
  /** The fees that stop in the old establishment (F-104 AC-35). */
  runningFees?: (RunningFees & { studentId: string }) | null;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (values: {
    establishmentId: string;
    levelId: string;
    classId: string;
    confirmOverCapacity: boolean;
    chargeRegistrationFee: boolean;
    paidInstallmentsChoice?: PaidInstallmentsChoice;
  }) => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const [value, setValue] = useState('');
  const [place, setPlace] = useState({ levelId: '', classId: '' });
  const [charge, setCharge] = useState(false);
  const [paid, setPaid] = useState(DECIDE_LATER);
  const target: MoveTarget | null = value
    ? { establishmentId: value, levelId: place.levelId }
    : null;
  const [reloadKey, setReloadKey] = useState(0);
  const placement = usePlacementData(value, undefined, reloadKey).data;
  const full = failure?.code === 'class.overCapacity';
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    if (full) setReloadKey((k) => k + 1);
  }
  const inUse = failure?.code === 'student.inUse';
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={cn('max-h-[90dvh] overflow-y-auto', SHEET_CONTENT)}
        data-testid="establishment-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('est.title')}</DialogTitle>
          <DialogDescription>{t('est.body', { name })}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit({
              establishmentId: value,
              ...place,
              confirmOverCapacity: isOverCapacity(
                placement?.levels ?? [],
                place.levelId,
                place.classId,
              ),
              chargeRegistrationFee: charge,
              ...paidInput(paid),
            });
          }}
        >
          {inUse ? (
            <Notice tone="destructive" role="alert" testId="establishment-in-use">
              {t('est.inUse')}
            </Notice>
          ) : (
            <FailureAlert failure={failure} testId="establishment" />
          )}
          <FieldSelect
            id="est-new"
            label={t('est.new')}
            value={value}
            onValueChange={(v) => {
              setValue(v);
              setPlace({ levelId: '', classId: '' });
              setCharge(false);
              setPaid(DECIDE_LATER);
            }}
            placeholder={t('common.choose')}
            options={options.map((o) => ({ value: o.id, label: o.label }))}
            error={failure?.fieldErrors?.establishmentId}
            data-testid="est-new"
          />
          {placement && placement.levels.length > 0 && (
            <PlacementFields
              idPrefix="est"
              data={placement}
              {...place}
              onChange={(levelId, classId) => {
                if (levelId !== place.levelId) setCharge(false);
                setPlace({ levelId, classId });
              }}
              errors={{
                offeredLevelId: failure?.fieldErrors?.['enrollment.offeredLevelId'],
                schoolClassId: failure?.fieldErrors?.['enrollment.schoolClassId'],
              }}
            />
          )}
          {runningFees && target && (
            <MoveEffect
              running={runningFees}
              target={target}
              chargeRegistration={charge}
              onChargeRegistration={setCharge}
              paid={{ value: paid, onChange: setPaid }}
            />
          )}
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={pending || inUse || paidBlocked(paid)}
              data-testid="establishment-confirm"
            >
              {pending ? t('common.saving') : t('action.changeEstablishment')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
