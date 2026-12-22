'use client';

import { useHydrated } from '@/components/use-hydrated';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { PageTitle } from '@/components/PageTitle';
import { RequiredLegend } from '@/components/RequiredLegend';
import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { addStudentToFamily, registerFamily } from '../actions';
import { familyLastName, nameGaps } from '../names';
import { normalizePhone } from '../phone';
import {
  ADDRESS_MAX,
  EMPTY_GUARDIAN,
  emptyStudent,
  NOTES_MAX,
  type GuardianValues,
  type RegistrationValues,
  type StudentValues,
} from '../schemas';
import type { DocumentGap, DuplicateStudent, FamilyLookupFamily } from '../types';
import { GENDERS, MAX_GUARDIANS, RELATIONSHIPS } from '../types';
import { useStudentAction } from '../use-student-action';
import { Card, PersonName, PhoneText, PrimaryBadge } from './bits';
import { DuplicateDialog } from './DuplicateDialog';
import { ErrorSummary, errorsUnder, NamePairs, useFieldMessage } from './form-bits';
import { type GapGroup, IncompleteCallout } from './IncompleteCallout';
import { KnownPhoneCallout, RelatedChildren } from './KnownPhoneCallout';

/** A family the new student joins (sibling mode): from the phone lookup or `?familyId=`. */
export type SiblingFamily = Pick<FamilyLookupFamily, 'id' | 'guardians' | 'children'>;

type Draft = { values: RegistrationValues; sibling: SiblingFamily | null };

type Lookup =
  | { phone: string; status: 'checking' }
  | { phone: string; status: 'none' }
  | { phone: string; status: 'rateLimited' }
  | { phone: string; status: 'sessionExpired' }
  | { phone: string; status: 'known'; family: FamilyLookupFamily };

const LOOKUP_DEBOUNCE_MS = 450;

/**
 * Nouvelle inscription (design §3.3, AC-1…AC-11): one page, guardians first (phone first, live
 * lookup of a known family), household address, then the student; sticky save bar. Sibling mode
 * replaces the guardians by the existing family. The input is a draft (sessionStorage, per user
 * and tenant, cleared on success and logout): it holds a minor's data in this tab only.
 */
export function RegistrationForm({
  tenantId,
  establishments,
  canSetMatricule,
  nextMatricule,
  initialSibling,
  actions,
}: {
  tenantId: string;
  /** The caller's establishments (labelled); a select from 2, read-only text otherwise. */
  establishments: Array<{ id: string; label: string }>;
  canSetMatricule: boolean;
  nextMatricule: string | null;
  initialSibling: SiblingFamily | null;
  actions: { register: typeof registerFamily; addToFamily: typeof addStudentToFamily };
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const router = useRouter();
  const message = useFieldMessage();
  const initial = useMemo<Draft>(
    () => ({
      values: {
        guardians: [EMPTY_GUARDIAN],
        primaryIndex: 0,
        addressText: '',
        student: emptyStudent(defaultEstablishment(initialSibling, establishments)),
      },
      sibling: initialSibling,
    }),
    [initialSibling, establishments],
  );
  const [draft, setDraft, clearDraft] = useFormDraft<Draft>(
    draftKey(tenantId, 'registration', initialSibling?.id ?? 'new'),
    initial,
  );
  const { values, sibling } = draft;
  const action = useStudentAction();
  const [attempt, setAttempt] = useState(0);
  const [duplicates, setDuplicates] = useState<DuplicateStudent[] | null>(null);
  const [lookups, setLookups] = useState<Record<number, Lookup>>({});
  const [dismissed, setDismissed] = useState<string[]>([]);
  const hydrated = useHydrated();
  const errors = action.failure?.fieldErrors ?? {};

  // ------------------------------------------------------------ live phone lookup (AC-8, Q18)
  const phones = values.guardians.map((g) => normalizePhone(g.phone));
  const phonesKey = phones.join('|');
  const lookedUp = useRef<Record<number, string>>({});
  useEffect(() => {
    if (sibling) return;
    const current = phonesKey.split('|');
    for (const i of Object.keys(lookedUp.current).map(Number)) {
      if (current[i] !== lookedUp.current[i]) {
        delete lookedUp.current[i];
        setLookups((l) => {
          const next = { ...l };
          delete next[i];
          return next;
        });
      }
    }
    const timer = setTimeout(() => {
      current.forEach((phone, i) => {
        if (!phone || lookedUp.current[i] === phone) return;
        lookedUp.current[i] = phone;
        setLookups((l) => ({ ...l, [i]: { phone, status: 'checking' } }));
        void lookup(phone).then((result) => {
          if (lookedUp.current[i] !== phone) return;
          setLookups((l) => ({ ...l, [i]: result }));
        });
      });
    }, LOOKUP_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [phonesKey, sibling]);

  /** Only the first known family is offered (Q18). */
  const offered = Object.entries(lookups)
    .map(([i, l]) => ({ index: Number(i), lookup: l }))
    .sort((a, b) => a.index - b.index)
    .find((x) => x.lookup.status === 'known');

  // ------------------------------------------------------------ updates
  const update = (fn: (v: RegistrationValues) => RegistrationValues) =>
    setDraft((d) => ({ ...d, values: fn(d.values) }));
  const setGuardian = (i: number, field: keyof GuardianValues, value: string) =>
    update((v) => ({
      ...v,
      guardians: v.guardians.map((g, j) => (j === i ? { ...g, [field]: value } : g)),
    }));
  const setStudent = (field: keyof StudentValues, value: string) =>
    update((v) => ({ ...v, student: { ...v.student, [field]: value } }));

  function addGuardian() {
    update((v) => ({ ...v, guardians: [...v.guardians, EMPTY_GUARDIAN] }));
  }
  function removeGuardian(i: number) {
    update((v) => ({
      ...v,
      guardians: v.guardians.filter((_, j) => j !== i),
      primaryIndex:
        v.primaryIndex === i ? 0 : v.primaryIndex > i ? v.primaryIndex - 1 : v.primaryIndex,
    }));
    lookedUp.current = {};
    setLookups({});
  }

  function joinFamily(family: FamilyLookupFamily) {
    setDraft((d) => ({
      sibling: { id: family.id, guardians: family.guardians, children: family.children },
      values: {
        ...d.values,
        student: {
          ...d.values.student,
          establishmentId: defaultEstablishment(
            family,
            establishments,
            d.values.student.establishmentId,
          ),
        },
      },
    }));
    action.setFailure(null);
  }

  function leaveFamily() {
    if (initialSibling) {
      clearDraft();
      router.replace('/students/new');
      return;
    }
    setDraft((d) => ({ ...d, sibling: null }));
    lookedUp.current = {};
    setLookups({});
    action.setFailure(null);
  }

  function dismiss(familyId: string, index: number) {
    setDismissed((d) => [...d, familyId]);
    document.getElementById(`g${index}-phone`)?.focus();
  }

  function submit(confirmDuplicate = false) {
    setAttempt((a) => a + 1);
    setDuplicates(null);
    const options = {
      onSuccess: () => clearDraft(),
      onFailure: (f: { duplicates?: DuplicateStudent[] }) => {
        if (f.duplicates?.length) setDuplicates(f.duplicates);
      },
    };
    if (sibling) {
      action.run(
        () =>
          actions.addToFamily({
            tenantId,
            familyId: sibling.id,
            student: values.student,
            confirmDuplicate,
          }),
        options,
      );
    } else {
      action.run(() => actions.register({ tenantId, values, confirmDuplicate }), options);
    }
  }

  // ------------------------------------------------------------ live warnings (AC-6)
  const gapGroups: GapGroup[] = [];
  const s = values.student;
  const studentGaps: DocumentGap[] = [...nameGaps(s)];
  if (s.lastNameFr || s.firstNameFr || s.lastNameAr || s.firstNameAr) {
    if (!s.birthDate) studentGaps.push('BIRTH_DATE');
    if (!s.gender) studentGaps.push('GENDER');
  }
  if (studentGaps.length) gapGroups.push({ who: 'student', gaps: studentGaps });
  if (!sibling) {
    values.guardians.forEach((g, i) => {
      const gaps = nameGaps(g);
      if (gaps.length) gapGroups.push({ who: { guardian: i + 1 }, gaps });
    });
  }

  // ------------------------------------------------------------ summary labels
  const who = (path: string) => {
    const g = /^guardians\[(\d+)\]/.exec(path);
    if (g) return t('reg.guardianN', { n: Number(g[1]) + 1 });
    if (path.startsWith('student.')) return t('summary.student');
    if (path === 'addressText') return t('summary.family');
    return null;
  };
  const fieldLabel = (path: string) => {
    const field = path.split('.').pop() ?? '';
    const key =
      field === 'establishmentId' ? 'establishment' : field === 'addressText' ? 'address' : field;
    return [
      'phone',
      'relationship',
      'lastNameFr',
      'firstNameFr',
      'lastNameAr',
      'firstNameAr',
      'email',
      'birthDate',
      'gender',
      'establishment',
      'matricule',
      'notes',
      'address',
    ].includes(key)
      ? t(`f.${key as 'phone'}`)
      : null;
  };

  const siblingName = sibling
    ? t('familyName', {
        name: familyLastName(
          sibling.guardians.find((g) => g.primary) ?? sibling.guardians[0],
          locale,
        ),
      })
    : '';
  const failureCode = action.failure?.code;
  const showCode =
    failureCode &&
    !action.failure?.duplicates &&
    Object.keys(errors).length === 0 &&
    failureCode !== 'server.error';

  return (
    <form
      noValidate
      className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 pb-4"
      data-testid="registration-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {/* Disabled until hydrated: a value typed earlier (slow computer) would be wiped. */}
      <fieldset disabled={!hydrated} className="contents" data-testid="registration-fields">
        <div className="flex flex-col gap-1">
          <PageTitle testId="registration-title">
            {sibling ? t('reg.titleSibling', { family: siblingName }) : t('reg.title')}
          </PageTitle>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            {sibling ? t('reg.subtitleSibling') : t('reg.subtitle')}
          </p>
          {(!sibling ||
            establishments.length > 1 ||
            (canSetMatricule && values.student.matriculeMode === 'manual')) && <RequiredLegend />}
        </div>

        <ErrorSummary errors={errors} who={who} fieldLabel={fieldLabel} focusKey={attempt} />
        {failureCode === 'server.error' && (
          <p
            role="alert"
            data-testid="registration-server-error"
            className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {t('reg.serverError')}
          </p>
        )}
        {showCode && <ActionErrorMessage code={failureCode} testId="registration-error" />}

        {sibling ? (
          <Card title={t('reg.sectionFamily')} testId="sibling-family">
            <p className="text-sm text-gray-700 dark:text-gray-300">
              {t('sib.banner', { family: siblingName })}
            </p>
            <ul className="flex flex-col gap-2">
              {sibling.guardians.map((g, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  <PersonName names={g} withOther className="font-medium" />
                  <span className="text-gray-500">· {t(`rel.${g.relationship}`)}</span>
                  {g.phone && (
                    <span className="text-gray-500">
                      · <PhoneText phone={g.phone} />
                    </span>
                  )}
                  {g.primary && <PrimaryBadge />}
                </li>
              ))}
            </ul>
            {sibling.children.length > 0 && (
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium">{t('known.children')}</span>
                <RelatedChildren items={sibling.children} />
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={leaveFamily}
              data-testid="sibling-leave"
            >
              {t('sib.leave')}
            </Button>
          </Card>
        ) : (
          <>
            <Card title={t('reg.sectionGuardians')} testId="guardians-section">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {t('reg.sectionGuardiansHelp')}
              </p>
              {values.guardians.map((g, i) => {
                const ge = errorsUnder(errors, `guardians[${i}].`);
                const l = lookups[i];
                const isPrimary = values.primaryIndex === i;
                const known = l?.status === 'known' ? l.family : null;
                const othersTyped = values.guardians.some(
                  (o, j) =>
                    (j !== i && Object.values(o).some((v) => v.trim() !== '')) ||
                    (j === i &&
                      (o.lastNameFr || o.firstNameFr || o.lastNameAr || o.firstNameAr || o.email)),
                );
                return (
                  <fieldset
                    key={i}
                    data-testid={`guardian-card-${i}`}
                    className="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 sm:p-4 dark:border-gray-800"
                  >
                    <legend className="px-1 text-sm font-semibold text-gray-800 dark:text-white/90">
                      {t('reg.guardianN', { n: i + 1 })}
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5">
                        <FieldText
                          id={`g${i}-phone`}
                          label={t('f.phone')}
                          type="tel"
                          inputMode="tel"
                          dir="ltr"
                          autoComplete="off"
                          className="text-start"
                          optional={!isPrimary}
                          required={isPrimary}
                          value={g.phone}
                          onValueChange={(v) => setGuardian(i, 'phone', v)}
                          error={ge.phone}
                          hint={t('f.phoneHint', { tn: '98 123 456', intl: '+33 6 12 34 56 78' })}
                          data-testid={`g${i}-phone`}
                        />
                        <p
                          role="status"
                          className="text-xs text-gray-500"
                          data-testid={`g${i}-lookup-status`}
                        >
                          {l?.status === 'checking' ? t('f.phoneChecking') : ''}
                          {l?.status === 'rateLimited' ? t('known.rateLimited') : ''}
                          {l?.status === 'sessionExpired' ? t('common.sessionExpired') : ''}
                        </p>
                      </div>
                      <FieldSelect
                        id={`g${i}-relationship`}
                        label={t('f.relationship')}
                        required
                        value={g.relationship}
                        onValueChange={(v) => setGuardian(i, 'relationship', v)}
                        placeholder={t('common.choose')}
                        options={RELATIONSHIPS.map((r) => ({ value: r, label: t(`rel.${r}`) }))}
                        error={ge.relationship}
                        errorMessage={
                          ge.relationship ? message('relationship', ge.relationship) : undefined
                        }
                        data-testid={`g${i}-relationship`}
                      />
                    </div>
                    {known && offered?.index === i && (
                      <KnownPhoneCallout
                        family={known}
                        dismissed={dismissed.includes(known.id)}
                        otherGuardiansTyped={!!othersTyped}
                        onAdd={() => joinFamily(known)}
                        onDismiss={() => dismiss(known.id, i)}
                      />
                    )}
                    <NamePairs
                      idPrefix={`g${i}`}
                      values={g}
                      onChange={(field, v) => setGuardian(i, field, v)}
                      errors={ge}
                    />
                    <FieldText
                      id={`g${i}-email`}
                      label={t('f.email')}
                      type="email"
                      dir="ltr"
                      className="text-start"
                      optional
                      value={g.email}
                      onValueChange={(v) => setGuardian(i, 'email', v)}
                      error={ge.email}
                      maxLength={254}
                      data-testid={`g${i}-email`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="flex min-h-11 items-start gap-2 text-sm">
                        <input
                          type="radio"
                          name="primary-guardian"
                          checked={isPrimary}
                          onChange={() => update((v) => ({ ...v, primaryIndex: i }))}
                          className="mt-1"
                          data-testid={`g${i}-primary`}
                        />
                        <span className="flex flex-col">
                          <span className="font-medium">{t('reg.primary')}</span>
                          <span className="text-xs text-gray-500">{t('reg.primaryHelp')}</span>
                        </span>
                      </label>
                      {i > 0 && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeGuardian(i)}
                          data-testid={`g${i}-remove`}
                        >
                          <Trash2Icon />
                          {t('reg.removeGuardian')}
                        </Button>
                      )}
                    </div>
                  </fieldset>
                );
              })}
              {values.guardians.length < MAX_GUARDIANS ? (
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  onClick={addGuardian}
                  data-testid="guardian-add"
                >
                  <PlusIcon />
                  {t('reg.addGuardian')}
                </Button>
              ) : (
                <p className="text-sm text-gray-600" data-testid="guardian-limit">
                  {t('reg.limit')}
                </p>
              )}
            </Card>

            <Card title={t('f.address')}>
              <FieldTextarea
                id="addressText"
                label={t('f.address')}
                optional
                value={values.addressText}
                onValueChange={(v) => update((x) => ({ ...x, addressText: v }))}
                hint={t('f.addressHelp')}
                maxLength={ADDRESS_MAX}
                error={errors.addressText}
                data-testid="addressText"
              />
            </Card>
          </>
        )}

        <Card title={t('reg.sectionStudent')} testId="student-section">
          <StudentFields
            values={values.student}
            onChange={setStudent}
            errors={errorsUnder(errors, 'student.')}
            establishments={establishments}
            canSetMatricule={canSetMatricule}
            nextMatricule={nextMatricule}
          />
          <IncompleteCallout groups={gapGroups} showCanSave />
        </Card>

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur sm:flex-row sm:justify-end dark:border-gray-800 dark:bg-gray-900/95">
          <Link href="/students" className={buttonVariants({ variant: 'outline' })}>
            {t('common.cancel')}
          </Link>
          <Button type="submit" disabled={action.pending} data-testid="registration-save">
            {action.pending ? t('common.saving') : sibling ? t('reg.saveSibling') : t('reg.save')}
          </Button>
        </div>

        <DuplicateDialog
          duplicates={duplicates}
          pending={action.pending}
          onBack={() => setDuplicates(null)}
          onConfirm={() => submit(true)}
        />
      </fieldset>
    </form>
  );
}

/** Student section shared by the registration and the sibling mode (design §3.3 "Élève"). */
function StudentFields({
  values,
  onChange,
  errors,
  establishments,
  canSetMatricule,
  nextMatricule,
}: {
  values: StudentValues;
  onChange: (field: keyof StudentValues, value: string) => void;
  errors: Record<string, string>;
  establishments: Array<{ id: string; label: string }>;
  canSetMatricule: boolean;
  nextMatricule: string | null;
}) {
  const t = useTranslations('students');
  const single = establishments.length === 1 ? establishments[0] : null;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('f.namesHelp')}</p>
      <NamePairs idPrefix="s" values={values} onChange={onChange} errors={errors} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldText
          id="s-birthDate"
          type="date"
          dir="ltr"
          className="text-start"
          label={t('f.birthDate')}
          optional
          value={values.birthDate}
          onValueChange={(v) => onChange('birthDate', v)}
          error={errors.birthDate}
          data-testid="s-birthDate"
        />
        <FieldSelect
          id="s-gender"
          label={t('f.gender')}
          optional
          value={values.gender}
          onValueChange={(v) => onChange('gender', v)}
          placeholder={t('common.choose')}
          options={GENDERS.map((g) => ({ value: g, label: t(`gender.${g}`) }))}
          error={errors.gender}
          data-testid="s-gender"
        />
        {single ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-400">
              {t('f.establishment')}
            </span>
            <span className="text-sm" data-testid="s-establishment-text">
              {single.label}
            </span>
          </div>
        ) : (
          <FieldSelect
            id="s-establishmentId"
            label={t('f.establishment')}
            required
            value={values.establishmentId}
            onValueChange={(v) => onChange('establishmentId', v)}
            placeholder={t('common.choose')}
            options={establishments.map((e) => ({ value: e.id, label: e.label }))}
            error={errors.establishmentId}
            data-testid="s-establishmentId"
          />
        )}
        {canSetMatricule ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-400">
              {t('f.matricule')}
            </legend>
            {(['auto', 'manual'] as const).map((mode) => (
              <label
                key={mode}
                className={cn(
                  'flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm',
                  values.matriculeMode === mode
                    ? 'border-brand-300 bg-brand-50 dark:bg-brand-500/10'
                    : 'border-gray-200 dark:border-gray-800',
                )}
              >
                <input
                  type="radio"
                  name="matricule-mode"
                  checked={values.matriculeMode === mode}
                  onChange={() => onChange('matriculeMode', mode)}
                  data-testid={`s-matricule-${mode}`}
                />
                {mode === 'auto'
                  ? t('f.matriculeAuto', { next: ltr(nextMatricule ?? '—') })
                  : t('f.matriculeManual')}
              </label>
            ))}
            {values.matriculeMode === 'manual' && (
              <FieldText
                id="s-matricule"
                label={t('f.matriculeValue')}
                required
                dir="ltr"
                className="text-start"
                value={values.matricule}
                onValueChange={(v) => onChange('matricule', v)}
                hint={t('f.matriculeHelp')}
                error={errors.matricule}
                maxLength={20}
                data-testid="s-matricule"
              />
            )}
          </fieldset>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label>{t('f.matricule')}</Label>
            <span className="text-sm text-gray-600 dark:text-gray-400">
              {t('f.matriculeAutoSecretary')}
            </span>
          </div>
        )}
      </div>
      <FieldTextarea
        id="s-notes"
        label={t('f.notes')}
        optional
        value={values.notes}
        onValueChange={(v) => onChange('notes', v)}
        hint={t('f.notesHelp')}
        maxLength={NOTES_MAX}
        error={errors.notes}
        data-testid="s-notes"
      />
    </div>
  );
}

/** The sibling's establishment when it is the caller's (AC-11), else the only/previous one. */
function defaultEstablishment(
  family: Pick<FamilyLookupFamily, 'children'> | null,
  establishments: Array<{ id: string }>,
  current = '',
): string {
  const mine = new Set(establishments.map((e) => e.id));
  const sibling = family?.children.find((c) => c.inScope && mine.has(c.establishment.id));
  if (sibling) return sibling.establishment.id;
  if (current && mine.has(current)) return current;
  return establishments.length === 1 ? establishments[0].id : '';
}

/** Left-to-right isolate (LRI…PDI) for a number inside a translated sentence (design §4 notes). */
const ltr = (value: string) => `\u2066${value}\u2069`;

async function lookup(phone: string): Promise<Lookup> {
  try {
    const res = await fetch('/bff/family-lookups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    if (res.status === 429) return { phone, status: 'rateLimited' };
    if (res.status === 401) return { phone, status: 'sessionExpired' };
    if (!res.ok) return { phone, status: 'none' };
    const body = (await res.json()) as { found: boolean; family?: FamilyLookupFamily | null };
    return body.found && body.family
      ? { phone, status: 'known', family: body.family }
      : { phone, status: 'none' };
  } catch {
    return { phone, status: 'none' };
  }
}
