'use client';

import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { ArrowLeftIcon, PencilIcon, PlusIcon, StarIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { InUseDialog } from '@/components/InUseDialog';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type {
  addGuardian,
  deleteFamily,
  removeGuardian,
  setPrimaryGuardian,
  updateFamilyAddress,
  updateGuardian,
} from '../actions';
import { displayName, establishmentName, familyLastName } from '../names';
import { ADDRESS_MAX, EMPTY_GUARDIAN, type GuardianValues } from '../schemas';
import type { ActionFailure, FamilyDetail, Guardian } from '../types';
import { MAX_GUARDIANS, RELATIONSHIPS } from '../types';
import { useStudentAction } from '../use-student-action';
import {
  Card,
  DoneStatus,
  InfoNote,
  MatriculeText,
  OtherEstablishmentBadge,
  PersonName,
  PhoneText,
  PrimaryBadge,
  ReadOnlyBadge,
  StatusBadge,
} from './bits';
import { ConfirmDialog } from './ConfirmDialog';
import { NamePairs, useFieldMessage } from './form-bits';

export type FamilyDetailActions = {
  updateAddress: typeof updateFamilyAddress;
  addGuardian: typeof addGuardian;
  updateGuardian: typeof updateGuardian;
  setPrimary: typeof setPrimaryGuardian;
  removeGuardian: typeof removeGuardian;
  remove: typeof deleteFamily;
};

type DialogState =
  | { kind: 'guardian'; guardian: Guardian | null }
  | { kind: 'address' }
  | { kind: 'primary'; guardian: Guardian }
  | { kind: 'remove'; guardian: Guardian }
  | { kind: 'delete' }
  | { kind: 'inUse' };

const valuesOf = (g: Guardian | null): GuardianValues =>
  g
    ? {
        phone: g.phone ?? '',
        relationship: g.relationship,
        lastNameFr: g.lastNameFr ?? '',
        firstNameFr: g.firstNameFr ?? '',
        lastNameAr: g.lastNameAr ?? '',
        firstNameAr: g.firstNameAr ?? '',
        email: g.email ?? '',
      }
    : EMPTY_GUARDIAN;

/**
 * Fiche famille (design §3.7, AC-13…AC-16, AC-23): guardians (n/4) with add / edit / make
 * primary / remove, household address, children (out-of-scope ones as name + establishment).
 * Buttons come from `allowedActions`; the guardian rules show their reason in the UI.
 */
export function FamilyDetailView({
  tenantId,
  family,
  showEstablishment,
  done,
  tab,
  history,
  actions,
}: {
  tenantId: string;
  family: FamilyDetail;
  showEstablishment: boolean;
  done?: string | null;
  tab: 'file' | 'history';
  history?: ReactNode;
  actions: FamilyDetailActions;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const action = useStudentAction();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const can = (a: FamilyDetail['allowedActions'][number]) => family.allowedActions.includes(a);
  const readOnly = !can('EDIT_ADDRESS');
  const primary = family.guardians.find((g) => g.primary) ?? family.guardians[0];
  const familyName = t('familyName', { name: familyLastName(primary, locale) });
  const ref = { tenantId, familyId: family.id };
  const atLimit = family.guardians.length >= MAX_GUARDIANS;
  const nameOf = (g: Guardian) => displayName(g, locale, 'natural').text;

  function open(state: DialogState) {
    action.setFailure(null);
    setDialog(state);
  }
  const close = () => setDialog(null);
  const closeOnSuccess = { onSuccess: close };
  const detailHref = `/families/${family.id}`;

  return (
    <div className="flex flex-col gap-5" data-testid="family-detail">
      <Link
        href="/families"
        className="inline-flex items-center gap-1 self-start text-sm text-gray-600 hover:text-brand-600 dark:text-gray-400"
      >
        <ArrowLeftIcon className="size-4 rtl:rotate-180" />
        {t('fam.back')}
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1
            tabIndex={-1}
            className="text-title-sm font-semibold text-gray-800 outline-none dark:text-white/90"
            data-testid="family-title"
          >
            {familyName}
          </h1>
          <Badge color="gray" size="sm" data-testid="badge-active-children">
            {t('badge.activeChildren', { n: family.activeStudentCount })}
          </Badge>
          {readOnly && <ReadOnlyBadge />}
        </div>
        <div className="flex flex-wrap gap-2">
          {can('ADD_SIBLING') && family.children.some((c) => c.inScope) && (
            <Link
              href={`/students/new?familyId=${family.id}`}
              className={buttonVariants({ variant: 'outline' })}
              data-testid="family-add-sibling"
            >
              <PlusIcon />
              {t('action.addSibling')}
            </Link>
          )}
          {can('DELETE') && family.studentCount === 0 && (
            <Button
              variant="destructive"
              onClick={() => open({ kind: 'delete' })}
              data-testid="family-delete"
            >
              <Trash2Icon />
              {t('fam.delete')}
            </Button>
          )}
        </div>
      </div>

      <DoneStatus message={done} />
      {action.failure?.code && !dialog && (
        <ActionErrorMessage code={action.failure.code} testId="family-action-error" />
      )}
      {family.studentCount === 0 ? (
        <InfoNote testId="family-no-student">{t('fam.noStudentInfo')}</InfoNote>
      ) : (
        family.activeStudentCount === 0 && (
          <InfoNote testId="family-no-active">{t('fam.noActiveChild')}</InfoNote>
        )
      )}

      {can('VIEW_HISTORY') && (
        <nav
          aria-label={t('detail.tabFile')}
          className="border-b border-gray-200 dark:border-gray-800"
        >
          <ul className="flex gap-1">
            {(['file', 'history'] as const).map((k) => (
              <li key={k}>
                <Link
                  href={k === 'file' ? detailHref : `${detailHref}?tab=history`}
                  prefetch={false}
                  aria-current={tab === k ? 'page' : undefined}
                  data-testid={`tab-${k}`}
                  className={cn(
                    '-mb-px block border-b-2 px-3 py-2 text-sm',
                    tab === k
                      ? 'border-brand-500 font-medium text-brand-600'
                      : 'border-transparent text-gray-600 hover:text-gray-800',
                  )}
                >
                  {k === 'file' ? t('detail.tabFile') : t('detail.tabHistory')}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {tab === 'history' ? (
        history
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card
            title={t('fam.guardians', { n: family.guardians.length })}
            testId="guardians-card"
            actions={
              can('ADD_GUARDIAN') && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={atLimit}
                  aria-describedby={atLimit ? 'guardian-limit' : undefined}
                  onClick={() => open({ kind: 'guardian', guardian: null })}
                  data-testid="guardian-add"
                >
                  <PlusIcon />
                  {t('fam.addGuardian')}
                </Button>
              )
            }
          >
            {can('ADD_GUARDIAN') && atLimit && (
              <p id="guardian-limit" className="text-sm text-gray-600" data-testid="guardian-limit">
                {t('fam.limitReached')}
              </p>
            )}
            <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-800">
              {family.guardians.map((g) => (
                <li key={g.id} className="flex flex-col gap-2 py-3" data-testid="guardian-row">
                  <div className="flex flex-wrap items-center gap-2">
                    <PersonName names={g} withOther order="natural" className="font-medium" />
                    {g.primary && <PrimaryBadge />}
                    {g.documentGaps.includes('NAME_AR') && (
                      <Badge color="warning" size="sm">
                        {t('fam.nameArMissing')}
                      </Badge>
                    )}
                    {g.documentGaps.includes('NAME_FR') && (
                      <Badge color="warning" size="sm">
                        {t('fam.nameFrMissing')}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-sm text-gray-600 dark:text-gray-400">
                    <span>{t(`rel.${g.relationship}`)}</span>
                    {g.phone && (
                      <>
                        · <PhoneText phone={g.phone} link />
                      </>
                    )}
                    {g.email && (
                      <>
                        · <bdi dir="ltr">{g.email}</bdi>
                      </>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {can('EDIT_GUARDIAN') && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => open({ kind: 'guardian', guardian: g })}
                        data-testid="guardian-edit"
                      >
                        <PencilIcon />
                        {t('common.edit')}
                      </Button>
                    )}
                    {!g.primary && can('SET_PRIMARY_GUARDIAN') && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!g.phone}
                        aria-describedby={!g.phone ? `no-phone-${g.id}` : undefined}
                        onClick={() => open({ kind: 'primary', guardian: g })}
                        data-testid="guardian-make-primary"
                      >
                        <StarIcon />
                        {t('fam.makePrimary')}
                      </Button>
                    )}
                    {!g.primary && can('REMOVE_GUARDIAN') && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => open({ kind: 'remove', guardian: g })}
                        data-testid="guardian-remove"
                      >
                        <Trash2Icon />
                        {t('fam.remove')}
                      </Button>
                    )}
                  </div>
                  {!g.primary && !g.phone && can('SET_PRIMARY_GUARDIAN') && (
                    <p id={`no-phone-${g.id}`} className="text-xs text-gray-500">
                      {t('fam.makePrimaryNoPhone')}
                    </p>
                  )}
                  {g.primary && family.guardians.length > 1 && can('REMOVE_GUARDIAN') && (
                    <p className="text-xs text-gray-500">{t('fam.primaryCannotRemove')}</p>
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <div className="flex flex-col gap-5">
            <Card
              title={t('fam.address')}
              testId="address-card"
              actions={
                can('EDIT_ADDRESS') && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => open({ kind: 'address' })}
                    data-testid="address-edit"
                  >
                    <PencilIcon />
                    {t('common.edit')}
                  </Button>
                )
              }
            >
              <p dir="auto" className="text-sm whitespace-pre-line" data-testid="family-address">
                {family.addressText ?? t('fam.noAddress')}
              </p>
            </Card>

            <Card title={t('fam.children')} testId="children-card">
              {family.children.length === 0 ? (
                <p className="text-sm text-gray-500">{t('fam.noChildren')}</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {family.children.map((c, i) => (
                    <li
                      key={c.id ?? `out-${i}`}
                      data-testid={c.inScope ? 'child-in-scope' : 'child-out-of-scope'}
                      className="flex flex-wrap items-center gap-2 text-sm"
                    >
                      {c.inScope && c.id ? (
                        <Link
                          href={`/students/${c.id}`}
                          prefetch={false}
                          className="text-brand-600 hover:underline"
                        >
                          <PersonName names={c} withOther />
                        </Link>
                      ) : (
                        <PersonName names={c} />
                      )}
                      {c.inScope ? (
                        <>
                          <span className="text-gray-500">
                            · <MatriculeText value={c.matricule} />
                          </span>
                          {showEstablishment && (
                            <span className="text-gray-500">
                              · {establishmentName(c.establishment, locale)}
                            </span>
                          )}
                          {c.status && <StatusBadge status={c.status} />}
                        </>
                      ) : (
                        <>
                          <span className="text-gray-500">
                            · {establishmentName(c.establishment, locale)}
                          </span>
                          <OtherEstablishmentBadge />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      {dialog?.kind === 'guardian' && (
        <GuardianDialog
          guardian={dialog.guardian}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(values) =>
            action.run(
              () =>
                dialog.guardian
                  ? actions.updateGuardian({
                      ...ref,
                      guardianId: dialog.guardian.id,
                      version: dialog.guardian.version,
                      primary: dialog.guardian.primary,
                      initial: valuesOf(dialog.guardian),
                      values,
                    })
                  : actions.addGuardian({ ...ref, values }),
              closeOnSuccess,
            )
          }
        />
      )}
      {dialog?.kind === 'address' && (
        <AddressDialog
          initial={family.addressText ?? ''}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(addressText) =>
            action.run(
              () => actions.updateAddress({ ...ref, version: family.version, addressText }),
              closeOnSuccess,
            )
          }
        />
      )}
      <ConfirmDialog
        open={dialog?.kind === 'primary'}
        title={
          dialog?.kind === 'primary' ? t('primary.title', { name: nameOf(dialog.guardian) }) : ''
        }
        description={
          dialog?.kind === 'primary' && primary
            ? t('primary.body', { previous: nameOf(primary) })
            : undefined
        }
        confirmLabel={t('fam.makePrimary')}
        pending={action.pending}
        errorCode={action.failure?.code ?? (action.failure?.fieldErrors ? 'request.invalid' : null)}
        onCancel={close}
        onConfirm={() =>
          dialog?.kind === 'primary' &&
          action.run(
            () =>
              actions.setPrimary({
                ...ref,
                guardianId: dialog.guardian.id,
                version: family.version,
              }),
            closeOnSuccess,
          )
        }
        testId="primary-dialog"
      />
      <ConfirmDialog
        open={dialog?.kind === 'remove'}
        title={
          dialog?.kind === 'remove' ? t('remove.title', { name: nameOf(dialog.guardian) }) : ''
        }
        description={t('remove.body')}
        confirmLabel={t('fam.remove')}
        destructive
        pending={action.pending}
        errorCode={action.failure?.code}
        onCancel={close}
        onConfirm={() =>
          dialog?.kind === 'remove' &&
          action.run(
            () =>
              actions.removeGuardian({
                ...ref,
                guardianId: dialog.guardian.id,
                version: dialog.guardian.version,
              }),
            {
              onSuccess: close,
              // Race (design §3.7): the red alert shows on the page.
              onFailure: (f) => f.code === 'guardian.cannotRemovePrimary' && close(),
            },
          )
        }
        testId="remove-dialog"
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('fam.deleteTitle', { family: familyName })}
        description={t('fam.deleteBody')}
        confirmLabel={t('fam.delete')}
        destructive
        pending={action.pending}
        errorCode={action.failure?.code === 'family.inUse' ? null : action.failure?.code}
        onCancel={close}
        onConfirm={() =>
          action.run(() => actions.remove({ ...ref, version: family.version }), {
            onSuccess: close,
            onFailure: (f) => f.code === 'family.inUse' && setDialog({ kind: 'inUse' }),
          })
        }
        testId="family-delete-dialog"
      />
      <InUseDialog
        sheet
        open={dialog?.kind === 'inUse'}
        title={t('inUse.title')}
        description={t('inUse.family')}
        actionLabel={t('common.close')}
        pending={false}
        onCancel={close}
        onDeactivate={close}
      />
    </div>
  );
}

function GuardianDialog({
  guardian,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  guardian: Guardian | null;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (values: GuardianValues) => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const message = useFieldMessage();
  const [values, setValues] = useState<GuardianValues>(() => valuesOf(guardian));
  const errors = failure?.fieldErrors ?? {};
  const set = (field: keyof GuardianValues, value: string) =>
    setValues((v) => ({ ...v, [field]: value }));
  const hasFields = Object.keys(errors).length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={cn('max-h-[90dvh] overflow-y-auto sm:max-w-2xl', SHEET_CONTENT)}
        data-testid="guardian-dialog"
      >
        <DialogHeader>
          <DialogTitle>{guardian ? t('guardian.editTitle') : t('guardian.addTitle')}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(values);
          }}
        >
          {failure?.code && !hasFields && (
            <ActionErrorMessage code={failure.code} testId="guardian-dialog-error" />
          )}
          {hasFields && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              data-testid="guardian-dialog-field-errors"
            >
              {t('common.fixErrors')}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldText
              id="gd-phone"
              label={t('f.phone')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              className="text-start"
              optional={!guardian?.primary}
              value={values.phone}
              onValueChange={(v) => set('phone', v)}
              error={errors.phone}
              hint={t('f.phoneHint', { tn: '98 123 456', intl: '+33 6 12 34 56 78' })}
              data-testid="gd-phone"
            />
            <FieldSelect
              id="gd-relationship"
              label={t('f.relationship')}
              value={values.relationship}
              onValueChange={(v) => set('relationship', v)}
              placeholder={t('common.choose')}
              options={RELATIONSHIPS.map((r) => ({ value: r, label: t(`rel.${r}`) }))}
              error={errors.relationship}
              errorMessage={
                errors.relationship ? message('relationship', errors.relationship) : undefined
              }
              data-testid="gd-relationship"
            />
          </div>
          <NamePairs idPrefix="gd" values={values} onChange={set} errors={errors} />
          <FieldText
            id="gd-email"
            label={t('f.email')}
            type="email"
            dir="ltr"
            className="text-start"
            optional
            value={values.email}
            onValueChange={(v) => set('email', v)}
            error={errors.email}
            data-testid="gd-email"
          />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="guardian-save">
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddressDialog({
  initial,
  pending,
  failure,
  onSubmit,
  onClose,
}: {
  initial: string;
  pending: boolean;
  failure: ActionFailure | null;
  onSubmit: (address: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations('students');
  const [value, setValue] = useState(initial);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t('common.close')}
        className={SHEET_CONTENT}
        data-testid="address-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('fam.address')}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit(value);
          }}
        >
          {failure?.code && (
            <ActionErrorMessage code={failure.code} testId="address-dialog-error" />
          )}
          <FieldTextarea
            id="family-address-input"
            label={t('f.address')}
            optional
            value={value}
            onValueChange={setValue}
            hint={t('f.addressHelp')}
            maxLength={ADDRESS_MAX}
            error={failure?.fieldErrors?.addressText}
            data-testid="family-address-input"
          />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="address-save">
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
