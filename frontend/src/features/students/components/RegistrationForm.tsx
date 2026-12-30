'use client';

import { ResultToast } from '@/components/ResultToast';
import { useHydrated } from '@/components/use-hydrated';
import { CircleCheckIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { PageTitle } from '@/components/PageTitle';
import { RequiredLegend } from '@/components/RequiredLegend';
import { Button } from '@/components/ui/button';
import { draftKey, useFormDraft } from '@/components/use-form-draft';
import { isOverCapacity, usePlacementData } from '@/features/enrollment/components/PlacementFields';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { useRouter } from '@/i18n/navigation';
import type { addStudentToFamily, registerFamily } from '../actions';
import { familyLastName, nameGaps } from '../names';
import { normalizePhone } from '../phone';
import {
  ADDRESS_MAX,
  EMPTY_GUARDIAN,
  emptyStudent,
  type GuardianValues,
  type RegistrationValues,
  type StudentValues,
} from '../schemas';
import type { ActionFailure, DocumentGap, DuplicateStudent, FamilyLookupFamily } from '../types';
import { MAX_GUARDIANS, RELATIONSHIPS } from '../types';
import { useStudentAction } from '../use-student-action';
import { PersonName, PhoneText, PrimaryBadge } from './bits';
import { DuplicateDialog } from './DuplicateDialog';
import { ErrorSummary, errorsUnder, NamePairs, useFieldMessage } from './form-bits';
import type { GapGroup } from './IncompleteCallout';
import { KnownPhoneCallout, RelatedChildren } from './KnownPhoneCallout';
import { RegistrationStudentFields } from './RegistrationStudentFields';
import { RegistrationSummary, typedLastName } from './RegistrationSummary';
import { FormSection, FormSheet } from '@/components/FormSheet';
import { PageHeader } from '@/components/PageHeader';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { Separator } from '@/components/ui/separator';

/** A family the new student joins (sibling mode): from the phone lookup or `?familyId=`. */
export type SiblingFamily = Pick<FamilyLookupFamily, 'id' | 'guardians' | 'children'>;

type Draft = { values: RegistrationValues; sibling: SiblingFamily | null };

type Lookup =
  | { phone: string; status: 'checking' }
  /** Checked: nobody has this number. */
  | { phone: string; status: 'none' }
  /** Not checked (network, server): never announced as free. */
  | { phone: string; status: 'failed' }
  | { phone: string; status: 'rateLimited' }
  | { phone: string; status: 'sessionExpired' }
  | { phone: string; status: 'known'; family: FamilyLookupFamily };

const LOOKUP_DEBOUNCE_MS = 450;

/**
 * Nouvelle inscription (docs/design/ui-redesign, AC-1…AC-11): one page in numbered steps: the main
 * guardian (phone first, live lookup of a known family) and the others, the student, the address;
 * a summary with the save button beside it. Sibling mode replaces the guardians by the existing
 * family. The first guardian is always the main one (changed later on the family page). The input is a draft (sessionStorage, per user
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
  const [placementKey, setPlacementKey] = useState(0);
  const placement = usePlacementData(
    hydrated ? values.student.establishmentId : null,
    undefined,
    placementKey,
  ).data;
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
  /** Known family the user has neither joined nor refused yet: saving waits for the answer. */
  const undecided =
    !sibling && offered?.lookup.status === 'known' && !dismissed.includes(offered.lookup.family.id)
      ? offered.lookup.family
      : null;

  // ------------------------------------------------------------ updates
  const update = (fn: (v: RegistrationValues) => RegistrationValues) =>
    setDraft((d) => ({ ...d, values: fn(d.values) }));
  const setGuardian = (i: number, field: keyof GuardianValues, value: string) =>
    update((v) => ({
      ...v,
      guardians: v.guardians.map((g, j) => (j === i ? { ...g, [field]: value } : g)),
    }));
  const setStudent = (field: keyof StudentValues, value: string) =>
    update((v) => ({
      ...v,
      student: {
        ...v.student,
        // Levels and classes belong to an establishment.
        ...(field === 'establishmentId' && NO_PLACE),
        [field]: value,
      },
    }));
  const setPlace = (levelId: string, classId: string) =>
    update((v) => ({ ...v, student: { ...v.student, levelId, classId } }));

  function addGuardian() {
    update((v) => ({ ...v, guardians: [...v.guardians, EMPTY_GUARDIAN] }));
  }
  function removeGuardian(i: number) {
    update((v) => ({
      ...v,
      guardians: v.guardians.filter((_, j) => j !== i),
    }));
    lookedUp.current = {};
    setLookups({});
  }

  function joinFamily(family: FamilyLookupFamily) {
    setDraft((d) => ({
      sibling: { id: family.id, guardians: family.guardians, children: family.children },
      values: {
        ...d.values,
        student: joined(
          d.values.student,
          defaultEstablishment(family, establishments, d.values.student.establishmentId),
        ),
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
    const confirmOverCapacity = isOverCapacity(
      placement?.levels ?? [],
      values.student.levelId ?? '',
      values.student.classId ?? '',
    );
    const options = {
      onSuccess: () => clearDraft(),
      onFailure: (f: ActionFailure) => {
        if (f.duplicates?.length) setDuplicates(f.duplicates);
        // The last place was just taken: show the class as it is now, with its warning.
        if (f.code === 'class.overCapacity') setPlacementKey((k) => k + 1);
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
            confirmOverCapacity,
          }),
        options,
      );
    } else {
      // A draft saved before the main guardian became the first one may say otherwise.
      const registration = { ...values, primaryIndex: 0 };
      action.run(
        () =>
          actions.register({
            tenantId,
            values: registration,
            confirmDuplicate,
            confirmOverCapacity,
          }),
        options,
      );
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
  const guardianTitle = (i: number) =>
    i === 0 ? t('reg.primary') : t('reg.guardianN', { n: i + 1 });
  const who = (path: string) => {
    const g = /^guardians\[(\d+)\]/.exec(path);
    if (g) return guardianTitle(Number(g[1]));
    if (path.startsWith('student.')) return t('summary.student');
    if (path === 'addressText') return t('summary.family');
    return null;
  };
  const fieldLabel = (path: string) => {
    const field = path.split('.').pop() ?? '';
    const key =
      {
        establishmentId: 'establishment',
        addressText: 'address',
        offeredLevelId: 'level',
        schoolClassId: 'class',
      }[field] ?? field;
    return [
      'phone',
      'secondPhone',
      'relationship',
      'lastNameFr',
      'firstNameFr',
      'lastNameAr',
      'firstNameAr',
      'email',
      'birthDate',
      'gender',
      'establishment',
      'level',
      'class',
      'matricule',
      'notes',
      'address',
    ].includes(key)
      ? t(`f.${key as 'phone'}`)
      : null;
  };

  const familyNameOf = (f: Pick<FamilyLookupFamily, 'guardians'>) =>
    t('familyName', {
      name: familyLastName(f.guardians.find((g) => g.primary) ?? f.guardians[0], locale),
    });
  const siblingName = sibling ? familyNameOf(sibling) : '';
  const newLastName = typedLastName(values.guardians[0], locale);
  const title = sibling ? t('reg.titleSibling', { family: siblingName }) : t('reg.title');
  const failureCode = action.failure?.code;
  const showCode =
    failureCode &&
    !action.failure?.duplicates &&
    Object.keys(errors).length === 0 &&
    failureCode !== 'server.error';

  return (
    <form
      noValidate
      className="mx-auto flex w-full max-w-6xl flex-col gap-6"
      data-testid="registration-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {/* Disabled until hydrated: a value typed earlier (slow computer) would be wiped. */}
      <fieldset disabled={!hydrated} className="contents" data-testid="registration-fields">
        <PageBreadcrumb
          parents={[{ href: '/students', label: t('detail.back') }]}
          current={title}
        />
        <PageHeader className="flex-col items-start gap-3">
          <PageTitle testId="registration-title">{title}</PageTitle>
          <p className="text-muted-foreground">
            {sibling ? t('reg.subtitleSibling') : t('reg.sectionGuardiansHelp')}
          </p>
          {(!sibling ||
            establishments.length > 1 ||
            (canSetMatricule && values.student.matriculeMode === 'manual')) && <RequiredLegend />}
        </PageHeader>

        <ErrorSummary errors={errors} who={who} fieldLabel={fieldLabel} focusKey={attempt} />
        {failureCode === 'server.error' && (
          <ResultToast
            tone="destructive"
            text={t('reg.serverError')}
            trigger={attempt}
            testId="registration-server-error"
          />
        )}
        {showCode && (
          <ActionErrorMessage code={failureCode} trigger={attempt} testId="registration-error" />
        )}

        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start lg:gap-10">
          <FormSheet>
            {sibling ? (
              <FormSection
                title={t('reg.step', { n: 1, title: siblingName })}
                testId="sibling-family"
              >
                <p>{t('sib.banner', { family: siblingName })}</p>
                <ul className="flex flex-col gap-2">
                  {sibling.guardians.map((g, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2">
                      <PersonName names={g} withOther className="font-medium" />
                      <span className="text-muted-foreground">· {t(`rel.${g.relationship}`)}</span>
                      {g.phone && (
                        <span className="text-muted-foreground">
                          · <PhoneText phone={g.phone} />
                        </span>
                      )}
                      {g.primary && <PrimaryBadge />}
                    </li>
                  ))}
                </ul>
                {sibling.children.length > 0 && (
                  <div className="flex flex-col gap-1">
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
              </FormSection>
            ) : (
              <FormSection
                title={t('reg.step', { n: 1, title: t('reg.primary') })}
                description={t('reg.primaryHelp')}
                testId="guardians-section"
              >
                {values.guardians.map((g, i) => {
                  const ge = errorsUnder(errors, `guardians[${i}].`);
                  const l = lookups[i];
                  const isPrimary = i === 0;
                  const known = l?.status === 'known' ? l.family : null;
                  const othersTyped = values.guardians.some(
                    (o, j) =>
                      (j !== i && Object.values(o).some((v) => v.trim() !== '')) ||
                      (j === i &&
                        (o.lastNameFr ||
                          o.firstNameFr ||
                          o.lastNameAr ||
                          o.firstNameAr ||
                          o.email)),
                  );
                  return (
                    <Fragment key={i}>
                      {!isPrimary && <Separator />}
                      <FieldSet data-testid={`guardian-card-${i}`} className="min-w-0">
                        <FieldLegend className={isPrimary ? 'sr-only' : 'mb-0'}>
                          {guardianTitle(i)}
                        </FieldLegend>
                        <div className="grid items-start gap-4 sm:grid-cols-2">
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
                              hint={t('f.phoneHint', {
                                tn: '98 123 456',
                                intl: '+33 6 12 34 56 78',
                              })}
                              data-testid={`g${i}-phone`}
                            />
                            <p
                              role="status"
                              className="text-muted-foreground"
                              data-testid={`g${i}-lookup-status`}
                            >
                              {l?.status === 'checking' ? t('f.phoneChecking') : ''}
                              {l?.status === 'rateLimited' ? t('known.rateLimited') : ''}
                              {l?.status === 'sessionExpired' ? t('common.sessionExpired') : ''}
                              {l?.status === 'none' && isPrimary && (
                                <span className="flex items-center gap-1.5 text-success">
                                  <CircleCheckIcon aria-hidden className="size-4 shrink-0" />
                                  {t('reg.phoneFree')}
                                </span>
                              )}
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
                        <div className="grid items-start gap-4 sm:grid-cols-2">
                          <FieldText
                            id={`g${i}-secondPhone`}
                            label={t('f.secondPhone')}
                            type="tel"
                            inputMode="tel"
                            dir="ltr"
                            className="text-start"
                            optional
                            value={g.secondPhone ?? ''}
                            onValueChange={(v) => setGuardian(i, 'secondPhone', v)}
                            error={ge.secondPhone}
                            data-testid={`g${i}-secondPhone`}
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
                        </div>
                        {!isPrimary && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="self-start"
                            onClick={() => removeGuardian(i)}
                            data-testid={`g${i}-remove`}
                          >
                            <Trash2Icon data-icon="inline-start" />
                            {t('reg.removeGuardian')}
                          </Button>
                        )}
                      </FieldSet>
                    </Fragment>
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
                    <PlusIcon data-icon="inline-start" />
                    {t('reg.addOther')}
                  </Button>
                ) : (
                  <p className="text-muted-foreground" data-testid="guardian-limit">
                    {t('reg.limit')}
                  </p>
                )}
              </FormSection>
            )}

            <FormSection
              title={t('reg.step', { n: 2, title: t('reg.sectionStudent') })}
              testId="student-section"
            >
              <RegistrationStudentFields
                values={values.student}
                onChange={setStudent}
                errors={errorsUnder(errors, 'student.')}
                establishments={establishments}
                canSetMatricule={canSetMatricule}
                nextMatricule={nextMatricule}
                placement={placement}
                onPlace={setPlace}
              />
            </FormSection>

            {!sibling && (
              <FormSection title={t('reg.step', { n: 3, title: t('f.address') })}>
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
              </FormSection>
            )}
          </FormSheet>

          <RegistrationSummary
            familyName={
              sibling ? siblingName : newLastName && t('familyName', { name: newLastName })
            }
            student={values.student}
            gapGroups={gapGroups}
            undecidedFamily={undecided && familyNameOf(undecided)}
            sibling={!!sibling}
            pending={action.pending}
          />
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

const NO_PLACE = { levelId: '', classId: '' };

/** The student in the family's establishment; a level chosen elsewhere is dropped. */
function joined(student: StudentValues, establishmentId: string): StudentValues {
  return {
    ...student,
    ...(establishmentId !== student.establishmentId && NO_PLACE),
    establishmentId,
  };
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

async function lookup(phone: string): Promise<Lookup> {
  try {
    const res = await fetch('/bff/family-lookups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    });
    if (res.status === 429) return { phone, status: 'rateLimited' };
    if (res.status === 401) return { phone, status: 'sessionExpired' };
    if (!res.ok) return { phone, status: 'failed' };
    const body = (await res.json()) as { found: boolean; family?: FamilyLookupFamily | null };
    return body.found && body.family
      ? { phone, status: 'known', family: body.family }
      : { phone, status: 'none' };
  } catch {
    return { phone, status: 'failed' };
  }
}
