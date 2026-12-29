'use client';

import { ResultToast } from '@/components/ResultToast';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { FieldText } from '@/components/FieldText';
import { FieldTextarea } from '@/components/FieldTextarea';
import { InUseDialog } from '@/components/InUseDialog';
import { PageTitle } from '@/components/PageTitle';
import { RequiredLegend } from '@/components/RequiredLegend';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { NewPaymentButton, type PayingSchool } from '@/features/payments/components/FamilyMoney';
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
import { displayName, familyLastName, scriptAttrs } from '../names';
import { ADDRESS_MAX, EMPTY_GUARDIAN, type GuardianValues } from '../schemas';
import type { ActionFailure, FamilyDetail, Guardian } from '../types';
import { RELATIONSHIPS } from '../types';
import { useStudentAction } from '../use-student-action';
import { DoneStatus, InfoNote, ReadOnlyBadge, RecordTabs } from './bits';
import { ConfirmDialog } from './ConfirmDialog';
import { AddressCard, ChildrenCard, FamilyFacts, GuardiansCard } from './FamilyFile';
import { NamePairs, useFieldMessage } from './form-bits';
import { PageHeader } from '@/components/PageHeader';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';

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
        secondPhone: g.secondPhone ?? '',
        relationship: g.relationship,
        lastNameFr: g.lastNameFr ?? '',
        firstNameFr: g.firstNameFr ?? '',
        lastNameAr: g.lastNameAr ?? '',
        firstNameAr: g.firstNameAr ?? '',
        email: g.email ?? '',
      }
    : EMPTY_GUARDIAN;

/**
 * Fiche famille (docs/design/ui-redesign, AC-13…AC-16, AC-23): name and key facts, guardians (n/4)
 * with add / edit / make primary / remove, children (out-of-scope ones as name + establishment),
 * household address.
 * Buttons come from `allowedActions`; the guardian rules show their reason in the UI.
 */
export function FamilyDetailView({
  tenantId,
  family,
  showEstablishment,
  payTo = [],
  done,
  tab,
  history,
  fees,
  childrenInFees = false,
  aside,
  actions,
}: {
  tenantId: string;
  family: FamilyDetail;
  showEstablishment: boolean;
  /** "Nouveau paiement" (F-105 AC-1): each school receives its own money. Empty: no payment. */
  payTo?: PayingSchool[];
  done?: string | null;
  tab: 'file' | 'history';
  history?: ReactNode;
  /** What is due and the months of each child (F-104, F-105), rendered by the page. */
  fees?: ReactNode;
  /** `fees` already lists the children: no second list. */
  childrenInFees?: boolean;
  /** Last payments and staff mark, beside the guardians. */
  aside?: ReactNode;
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
  const otherScript = locale === 'ar' ? 'fr' : 'ar';
  const otherLastName = otherScript === 'ar' ? primary?.lastNameAr : primary?.lastNameFr;
  const nameOf = (g: Guardian) => displayName(g, locale, 'natural').text;

  function open(state: DialogState) {
    action.setFailure(null);
    setDialog(state);
  }
  const close = () => setDialog(null);
  const closeOnSuccess = { onSuccess: close };
  const detailHref = `/families/${family.id}`;

  return (
    <div className="flex flex-col gap-6" data-testid="family-detail">
      <PageBreadcrumb
        parents={[
          { href: '/students', label: t('list.title') },
          { href: '/families', label: t('fam.back') },
        ]}
        current={familyName}
      />
      <PageHeader>
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <PageTitle testId="family-title">{familyName}</PageTitle>
            {readOnly && <ReadOnlyBadge />}
          </div>
          {otherLastName && (
            <p className="text-start text-muted-foreground" data-testid="family-subtitle">
              <bdi {...scriptAttrs(otherScript)}>
                {t(`familyNameIn.${otherScript}`, { name: otherLastName })}
              </bdi>
            </p>
          )}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          <NewPaymentButton familyId={family.id} schools={payTo} />
          {can('ADD_SIBLING') && family.children.some((c) => c.inScope) && (
            <Link
              href={`/students/new?familyId=${family.id}`}
              className={buttonVariants({
                variant: 'outline',
                className: 'w-full sm:w-auto',
              })}
              data-testid="family-add-sibling"
            >
              <PlusIcon data-icon="inline-start" />
              {t('action.addSibling')}
            </Link>
          )}
          {can('DELETE') && family.studentCount === 0 && (
            <Button
              variant="destructive"
              className="w-full sm:w-auto"
              onClick={() => open({ kind: 'delete' })}
              data-testid="family-delete"
            >
              <Trash2Icon data-icon="inline-start" />
              {t('fam.delete')}
            </Button>
          )}
        </div>
      </PageHeader>
      <FamilyFacts family={family} primary={primary} />

      <DoneStatus message={done} />
      {action.failure?.code && !dialog && (
        <ActionErrorMessage
          code={action.failure.code}
          trigger={action.failure}
          testId="family-action-error"
        />
      )}
      {family.studentCount === 0 ? (
        <InfoNote testId="family-no-student">{t('fam.noStudentInfo')}</InfoNote>
      ) : (
        family.activeStudentCount === 0 && (
          <InfoNote testId="family-no-active">{t('fam.noActiveChild')}</InfoNote>
        )
      )}

      {can('VIEW_HISTORY') && (
        <RecordTabs
          label={t('detail.tabFile')}
          current={tab}
          fileHref={detailHref}
          fileLabel={t('detail.tabFile')}
          historyLabel={t('detail.tabHistory')}
        />
      )}

      {tab === 'history' ? (
        history
      ) : (
        <>
          {fees}
          <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
            <div className="flex min-w-0 flex-col gap-4">
              <GuardiansCard
                family={family}
                handlers={{
                  onAdd: () => open({ kind: 'guardian', guardian: null }),
                  onEdit: (guardian) => open({ kind: 'guardian', guardian }),
                  onMakePrimary: (guardian) => open({ kind: 'primary', guardian }),
                  onRemove: (guardian) => open({ kind: 'remove', guardian }),
                }}
              />
              <AddressCard
                address={family.addressText}
                onEdit={can('EDIT_ADDRESS') ? () => open({ kind: 'address' }) : undefined}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              {!childrenInFees && (
                <ChildrenCard family={family} showEstablishment={showEstablishment} />
              )}
              {aside}
            </div>
          </div>
        </>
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
          <RequiredLegend />
          {failure?.code && !hasFields && (
            <ActionErrorMessage
              code={failure.code}
              trigger={failure}
              testId="guardian-dialog-error"
            />
          )}
          {hasFields && (
            <ResultToast
              tone="destructive"
              text={t('common.fixErrors')}
              trigger={failure}
              testId="guardian-dialog-field-errors"
            />
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldText
              id="gd-phone"
              label={t('f.phone')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              className="text-start"
              optional={!guardian?.primary || !guardian.phone}
              required={!!guardian?.primary && !!guardian.phone}
              value={values.phone}
              onValueChange={(v) => set('phone', v)}
              error={errors.phone}
              hint={t('f.phoneHint', { tn: '98 123 456', intl: '+33 6 12 34 56 78' })}
              data-testid="gd-phone"
            />
            <FieldSelect
              id="gd-relationship"
              label={t('f.relationship')}
              required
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
            <FieldText
              id="gd-secondPhone"
              label={t('f.secondPhone')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              className="text-start"
              optional
              value={values.secondPhone}
              onValueChange={(v) => set('secondPhone', v)}
              error={errors.secondPhone}
              data-testid="gd-secondPhone"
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
            <ActionErrorMessage
              code={failure.code}
              trigger={failure}
              testId="address-dialog-error"
            />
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
