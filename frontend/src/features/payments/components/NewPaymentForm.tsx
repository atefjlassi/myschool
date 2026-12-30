'use client';

import { FieldDate } from '@/components/FieldDate';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { FieldSelect } from '@/components/FieldSelect';
import { PageHeader } from '@/components/PageHeader';
import { PageTitle } from '@/components/PageTitle';
import { Section } from '@/components/Section';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SHEET_CONTENT, SHEET_FOOTER } from '@/components/bottom-sheet';
import { useHydrated } from '@/components/use-hydrated';
import { WarningCallout } from '@/components/WarningCallout';
import { Note } from '@/features/fees/components/FeePlanView';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { DoneStatus } from '@/features/students/components/bits';
import { displayName, establishmentName } from '@/features/students/names';
import { Link, useRouter } from '@/i18n/navigation';
import { formatMoney, isZero, sumAmounts } from '@/lib/money';
import type { recordPayment, RecordInput, spendCredit } from '../actions';
import {
  addRow,
  amountField,
  emptyRow,
  type FormErrors,
  type MeansRow,
  meansInput,
  placeErrors,
  proposalRequest,
  sharingErrors,
  totalOf,
  typedSharing,
  validate,
} from '../form';
import { firstName, ltr } from '../format';
import { newPaymentHref, savedHref } from '../links';
import type {
  ActionFailure,
  FamilyAccount,
  PaymentMethod,
  PossibleDuplicate,
  SharingLineInput,
} from '../types';
import { useLeavePage } from '@/components/use-leave-page';
import { useMoneyAction } from '../use-money-action';
import { useSharing } from '../use-sharing';
import { BackLink, DangerNote, TaxIdWarning, useFamilyText } from './bits';
import { UseCreditDialog } from './CreditDialogs';
import { DuplicateDialog } from './DuplicateDialog';
import { MeansFields } from './MeansFields';
import { ErrorText, useErrorText } from './MoneyField';
import { PaymentYear } from './PaymentYear';
import { SharingPanel } from './SharingPanel';

type Actions = { record: typeof recordPayment; spendCredit: typeof spendCredit };

/**
 * "Nouveau paiement" for one family (F-105 screen 2, AC-1 to AC-15, AC-24, AC-25, AC-51): what the
 * family gives, and the sharing the server proposes while the user types. Enter saves. The key is
 * made once for the form and kept on every retry, so a payment is never saved twice (AC-13).
 */
export function NewPaymentForm({
  tenantId,
  account,
  today,
  isLead,
  canOpenTaxId,
  actions,
}: {
  tenantId: string;
  account: FamilyAccount;
  /** `YYYY-MM-DD` in Tunis. */
  today: string;
  /** OWNER or DIRECTOR here: nobody to ask for an older date. */
  isLead: boolean;
  canOpenTaxId: boolean;
  actions: Actions;
}) {
  const t = useTranslations('payments');
  const ts = useTranslations('students');
  const locale = useLocale();
  const router = useRouter();
  const hydrated = useHydrated();
  const familyText = useFamilyText();
  const errorText = useErrorText(account.earliestPaymentDate);
  const { family, establishment, balance, installments, guardians } = account;

  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const nextKey = useRef(1);
  const [rows, setRows] = useState<MeansRow[]>([emptyRow(0, 'CASH')]);
  const [payer, setPayer] = useState(
    () => (guardians.find((g) => g.primary) ?? guardians[0])?.id ?? '',
  );
  const [date, setDate] = useState(today);
  /** Lines changed by hand; `null` = the proposal of the server. */
  const [typed, setTyped] = useState<Record<string, string> | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [conflict, setConflict] = useState(0);
  const [duplicate, setDuplicate] = useState<{ found: PossibleDuplicate; sent: Sent } | null>(null);
  const [usingCredit, setUsingCredit] = useState(false);
  const [creditUsed, setCreditUsed] = useState(false);
  const [checkCredit, setCheckCredit] = useState(false);
  const [waiting, setWaiting] = useState(false);

  const form = useRef<HTMLFormElement>(null);
  const conflictNote = useRef<HTMLDivElement>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  /** Something changed since the proposal was asked by Enter: do not save it. */
  const edits = useRef(0);
  /** After a conflict, the new proposal is read before it is saved (AC-15). */
  const mustRead = useRef(false);
  const { pending, failure, run, setFailure } = useMoneyAction();

  const total = totalOf(rows);
  const byHand = typed && typedSharing(typed, installments);
  const byHandWrong = typed
    ? Object.keys(sharingErrors(typed, installments, total)).length > 0
    : false;
  const sharing = useSharing(
    establishment.id,
    family.id,
    byHandWrong ? null : proposalRequest(rows, byHand),
  );
  const dirty = typed !== null || rows.some((r) => r.amount.trim() || r.number.trim());
  const leaving = useLeavePage(dirty);
  const busy = pending || waiting;

  useEffect(() => {
    // A closed field takes no focus.
    if (hydrated) form.current?.querySelector<HTMLInputElement>('[data-first]')?.focus();
  }, [hydrated]);
  useEffect(() => {
    if (conflict > 0) conflictNote.current?.focus();
  }, [conflict]);

  /** Any change: the messages of the last save do not fit any more. */
  function changed(...fields: string[]) {
    edits.current++;
    setCheckCredit(false);
    setCreditUsed(false);
    if (failure) setFailure(null);
    if (fields.some((f) => f in errors)) {
      setErrors(Object.fromEntries(Object.entries(errors).filter(([f]) => !fields.includes(f))));
    }
  }
  const focusOn = (selector: string) =>
    setTimeout(() => form.current?.querySelector<HTMLElement>(selector)?.focus());
  const show = (found: FormErrors) => {
    setErrors(found);
    focusOn('[aria-invalid="true"]');
  };

  function setRow(key: number, patch: Partial<MeansRow>) {
    if (pending) return;
    changed(...Object.keys(patch).map((f) => `m${key}.${f}`), 'sharing');
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }
  function add(method: PaymentMethod) {
    const key = nextKey.current++;
    changed();
    setErrors({});
    setRows((all) => addRow(all, method, key, today));
    focusOn(`#m${key}-amount`);
  }
  function remove(key: number) {
    changed();
    setErrors({});
    setRows((all) => {
      const rest = all.filter((r) => r.key !== key);
      return rest.length > 0 ? rest : [emptyRow(nextKey.current++, 'CASH')];
    });
    focusOn('[data-amount]');
  }

  function save(sent: Sent, confirmed: boolean) {
    run(() => actions.record({ ...sent.input, tenantId, confirmPossibleDuplicate: confirmed }), {
      leaves: true,
      onSuccess: ({ paymentId }) => {
        leaving.release();
        // In place of the form: Back never shows a payment that is saved as if it were not.
        router.replace(savedHref({ establishmentId: establishment.id, paymentId }));
      },
      onFailure: (f) => refused(f, sent),
    });
  }

  function refused(f: ActionFailure, sent: Sent) {
    setDuplicate(null);
    if (f.duplicate) {
      setFailure(null);
      setDuplicate({ found: f.duplicate, sent });
    } else if (f.code === 'resource.conflict' || (f.code && isExceeded(f) && !sent.byHand)) {
      setFailure(null);
      setTyped(null);
      setErrors({});
      mustRead.current = true;
      sharing.reload();
      setConflict((n) => n + 1);
      if (f.code !== 'resource.conflict') router.refresh();
    } else if (f.fieldErrors) {
      const placed = placeErrors(f.fieldErrors, rows, sent.input.sharing);
      if (Object.keys(placed).some((k) => k !== 'form')) setFailure(null);
      show(placed);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !hydrated) return;
    const found = validate({ rows, date, typed }, account, today);
    if (Object.keys(found).length > 0) return show(found);
    setErrors({});
    let lines: SharingLineInput[] | null = byHand;
    if (!lines) {
      const seen = sharing.state !== null;
      const asked = edits.current;
      setWaiting(true);
      const answer = await sharing.now();
      setWaiting(false);
      if (answer?.status !== 'ready' || edits.current !== asked) return;
      const { proposal } = answer;
      // Enter pressed before the proposal was on the screen: money that becomes credit is read first.
      if (!seen && (mustRead.current || (installments.length > 0 && !isZero(proposal.credit)))) {
        mustRead.current = false;
        return setCheckCredit(!isZero(proposal.credit));
      }
      lines = proposal.lines.map((l) => ({
        installmentId: l.installment.id,
        amount: l.amount,
        left: l.installment.left,
      }));
    }
    mustRead.current = false;
    save(
      {
        byHand: byHand !== null,
        input: {
          establishmentId: establishment.id,
          idempotencyKey,
          familyId: family.id,
          payerGuardianId: payer,
          paymentDate: date,
          means: meansInput(rows),
          sharing: lines,
        },
      },
      false,
    );
  }

  const canRecord = account.allowedActions.includes('RECORD_PAYMENT');
  const canUseCredit = account.allowedActions.includes('USE_CREDIT') && !isZero(balance.credit);
  const years = account.inactivePlanYears.map(ltr).join(', ');
  const applied = new Map(
    byHand
      ? byHand.map((l) => [l.installmentId, l.amount])
      : typed
        ? []
        : (sharing.proposal?.lines ?? []).map((l) => [l.installment.id, l.amount]),
  );

  return (
    <div className="flex flex-col gap-6" data-testid="new-payment">
      <BackLink
        href={`/payments?${new URLSearchParams({ establishment: establishment.id })}`}
        current={t('new')}
      >
        {t('back')}
      </BackLink>
      <PageHeader>
        <PageTitle testId="new-payment-title">{t('new')}</PageTitle>
        <Link
          href={newPaymentHref(establishment.id)}
          prefetch={false}
          className={buttonVariants({ variant: 'outline' })}
          data-testid="other-family"
        >
          {t('form.other')}
        </Link>
      </PageHeader>
      {conflict > 0 && (
        <div ref={conflictNote} tabIndex={-1} key={conflict} className="outline-none">
          <DangerNote alert testId="payment-conflict">
            {t('form.conflict')}
          </DangerNote>
        </div>
      )}
      <DoneStatus message={creditUsed ? t('saved') : null} />

      <div
        data-testid="payment-family"
        className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b pb-6"
      >
        <div className="min-w-0 flex-1 basis-60">
          <span className="flex flex-wrap items-center gap-2">
            <strong className="font-heading text-xl font-semibold">{familyText(family)}</strong>
            {account.former && (
              <Badge variant="secondary" data-testid="former-student">
                {t('former')}
              </Badge>
            )}
          </span>
          <span className="flex flex-wrap gap-x-4 text-muted-foreground">
            {family.students.map((s) => (
              <span key={s.id}>{`${firstName(s, locale)} ${ltr(s.matricule)}`}</span>
            ))}
            <span>{establishmentName(establishment, locale)}</span>
          </span>
        </div>
        <Figure label={t('balance.left')} value={balance.left} testId="family-left" />
        {!isZero(balance.credit) && (
          <Figure label={t('form.creditAvailable')} value={balance.credit} testId="family-credit" />
        )}
        {canUseCredit && !isZero(balance.left) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!hydrated}
            onClick={() => setUsingCredit(true)}
            data-testid="use-credit-open"
          >
            {t('dialog.useConfirm')}
          </Button>
        )}
      </div>
      {canRecord && (
        <PaymentYear
          installments={installments}
          students={family.students}
          applied={applied}
          today={today}
          className="max-lg:order-2"
        />
      )}

      {account.inactivePlanYears.length > 0 ? (
        <WarningCallout testId="plan-not-active">
          {isZero(balance.left) ? t('form.noPlan', { years }) : t('form.noPlanLater', { years })}
        </WarningCallout>
      ) : (
        isZero(balance.left) && <Note testId="nothing-to-pay">{t('form.nothing')}</Note>
      )}
      {account.receiptWarnings.includes('TAX_ID_MISSING') && (
        <TaxIdWarning canOpen={canOpenTaxId} />
      )}

      {!canRecord ? (
        <ActionErrorMessage code="organization.suspended" testId="payment-closed" inPage />
      ) : (
        <form
          ref={form}
          noValidate
          onSubmit={submit}
          // Narrow: the cards join the page, and the months go between the amount and the sharing.
          className="items-start gap-6 max-lg:contents lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
        >
          <Section sheet title={t('form.gives')} className="max-lg:order-1">
            {/* Closed until the page is ready: what is typed before would be seen, but not counted. */}
            <fieldset disabled={!hydrated} className="contents">
              <MeansFields
                rows={rows}
                errors={errors}
                proposal={sharing.proposal}
                loading={sharing.loading}
                students={family.students}
                dueToday={account.dueToday}
                onChange={setRow}
                onAdd={add}
                onRemove={remove}
                onDueToday={(key) => {
                  setRow(key, { amount: amountField(account.dueToday) });
                  focusOn('[type="submit"]');
                }}
              />
              <div className="grid items-start gap-4 border-t pt-5 sm:grid-cols-2">
                <FieldSelect
                  id="payer"
                  label={t('form.payer')}
                  value={payer}
                  options={guardians.map((g) => ({
                    value: g.id,
                    label: t('form.payerOption', {
                      name: displayName(g, locale, 'natural').text,
                      relationship: ts(`rel.${g.relationship}`),
                    }),
                  }))}
                  onValueChange={(id) => {
                    changed('payer');
                    setPayer(id);
                  }}
                  error={errors.payer}
                  errorMessage={errors.payer && errorText(errors.payer)}
                  data-testid="payer"
                />
                <FieldDate
                  id="payment-date"
                  data-testid="payment-date"
                  label={t('form.paymentDate')}
                  min={account.earliestPaymentDate}
                  max={today}
                  value={date}
                  onValueChange={(value) => {
                    changed('paymentDate');
                    setDate(value);
                  }}
                  errorMessage={
                    errors.paymentDate &&
                    `${errorText(errors.paymentDate)}${
                      errors.paymentDate === 'old' && !isLead ? ` ${t('askDirector')}` : ''
                    }`
                  }
                />
              </div>
            </fieldset>
          </Section>

          <SharingPanel
            installments={installments}
            students={family.students}
            left={balance.left}
            total={total}
            typed={typed}
            byHandTotal={byHand && sumAmounts(byHand.map((l) => l.amount))}
            errors={errors}
            sharing={sharing}
            onEdit={() => {
              changed();
              setTyped(
                Object.fromEntries(
                  (sharing.proposal?.lines ?? []).map((l) => [
                    l.installment.id,
                    amountField(l.amount),
                  ]),
                ),
              );
              focusOn('[data-testid="share-input"]');
            }}
            onReset={() => {
              changed();
              setErrors({});
              setTyped(null);
              focusOn('[data-testid="sharing-edit"]');
            }}
            onChange={(id, value) => {
              changed(`share.${id}`, 'sharing');
              setTyped((all) => ({ ...all, [id]: value }));
            }}
          >
            {checkCredit && (
              <p role="status" className="text-sm font-medium" data-testid="check-credit">
                {t('form.checkCredit')}
              </p>
            )}
            {failure?.code === 'server.error' ? (
              <DangerNote alert testId="payment-no-answer">
                {t('form.network')}
              </DangerNote>
            ) : (
              <ActionErrorMessage code={failure?.code} trigger={failure} testId="payment-error" />
            )}
            <ErrorText id="payment-form-error">{errors.form && errorText('form')}</ErrorText>
            <Button
              type="submit"
              className="w-full"
              disabled={!hydrated || busy}
              data-testid="payment-save"
            >
              {pending
                ? t('saving')
                : isZero(total)
                  ? t('form.save')
                  : t('form.saveAmount', { amount: formatMoney(total, locale) })}
            </Button>
          </SharingPanel>
        </form>
      )}

      {usingCredit && (
        <UseCreditDialog
          tenantId={tenantId}
          account={account}
          action={actions.spendCredit}
          onClose={() => setUsingCredit(false)}
          onDone={() => {
            setUsingCredit(false);
            changed();
            setTyped(null);
            setCreditUsed(true);
            sharing.reload();
          }}
        />
      )}
      {duplicate && (
        <DuplicateDialog
          found={duplicate.found}
          pending={pending}
          onBack={() => setDuplicate(null)}
          onConfirm={() => save(duplicate.sent, true)}
        />
      )}
      {leaving.asking && (
        <Dialog open onOpenChange={(open) => !open && leaving.stay()}>
          <DialogContent
            closeLabel={t('close')}
            className={SHEET_CONTENT}
            initialFocus={stayButton}
            data-testid="leave-page"
          >
            <DialogHeader>
              <DialogTitle>{t('leave.title')}</DialogTitle>
              <DialogDescription>{t('leave.body')}</DialogDescription>
            </DialogHeader>
            <DialogFooter className={SHEET_FOOTER}>
              <Button
                variant="destructive"
                onClick={leaving.leave}
                data-testid="leave-page-confirm"
              >
                {t('leave.leave')}
              </Button>
              <Button ref={stayButton} onClick={leaving.stay} data-testid="leave-page-stay">
                {t('leave.stay')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/** What was sent: a confirmed duplicate sends the same thing again. */
type Sent = {
  byHand: boolean;
  input: Omit<RecordInput, 'tenantId' | 'confirmPossibleDuplicate'>;
};
const isExceeded = (f: ActionFailure) => f.code === 'payment.exceedsInstallment';

function Figure({ label, value, testId }: { label: string; value: string; testId: string }) {
  const locale = useLocale();
  return (
    <div>
      <span className="block text-muted-foreground">{label}</span>
      <strong className="font-heading text-xl font-semibold tabular-nums" data-testid={testId}>
        {formatMoney(value, locale)}
      </strong>
    </div>
  );
}
