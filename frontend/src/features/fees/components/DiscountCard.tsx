import { useLocale, useTranslations } from 'next-intl';
import { Section } from '@/components/Section';
import { monthName, plannedRules, rulesAt, typedDiscount } from '../plan';
import type { DiscountValue, FeePlan } from '../types';
import { feeName } from './bits';
import { EditButton } from './EditButton';
import type { DiscountType } from './RulesDialog';

export function DiscountCard({
  plan,
  type,
  onEdit,
  disabled,
}: {
  plan: FeePlan;
  type: DiscountType;
  onEdit: (() => void) | null;
  disabled: boolean;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  return (
    <Section
      title={t(`${type}.title`)}
      testId={`discount-${type}`}
      actions={
        onEdit && (
          <EditButton
            name={t(`${type}.title`)}
            onClick={onEdit}
            disabled={disabled}
            testId={`rules-edit-${type}`}
          />
        )
      }
    >
      <DiscountLines plan={plan} type={type} rules={rulesAt(plan, null)} />
      {plannedRules(plan).map((r) => (
        <div
          key={r.fromMonth}
          className="flex flex-col gap-1.5 border-t pt-3"
          data-testid="discount-planned"
        >
          <p className="font-medium">
            {t('discount.planned', { month: monthName(r.fromMonth, locale) })}
          </p>
          <DiscountLines plan={plan} type={type} rules={rulesAt(plan, r.fromMonth)} />
        </div>
      ))}
      <p className="text-muted-foreground">{t(`${type}.help`)}</p>
    </Section>
  );
}

function DiscountLines({
  plan,
  type,
  rules,
}: {
  plan: FeePlan;
  type: DiscountType;
  rules: ReturnType<typeof rulesAt>;
}) {
  const t = useTranslations('feePlan');
  const locale = useLocale();
  const feeIds = type === 'sibling' ? rules.siblingFeeIds : rules.staffFeeIds;
  const lines =
    type === 'sibling'
      ? rules.sibling.map((r) => ({
          name: t(`sibling.rank${r.childRank}` as 'sibling.rank2'),
          value: r as DiscountValue,
        }))
      : rules.staff
        ? [{ name: t('staff.label'), value: rules.staff }]
        : [];
  const fees = plan.fees.filter((f) => feeIds.includes(f.id)).map((f) => feeName(f, locale));
  if (lines.length === 0) return <p>{t('discount.none')}</p>;
  return (
    <>
      <ul className="flex flex-col gap-1.5">
        {lines.map((line) => (
          <li key={line.name} className="flex justify-between gap-4">
            <span>{line.name}</span>
            <bdi className="font-medium">
              <DiscountText value={line.value} />
            </bdi>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        {fees.length > 0 ? t('discount.on', { fees: fees.join(', ') }) : t('discount.onNothing')}
      </p>
    </>
  );
}

function DiscountText({ value }: { value: DiscountValue }) {
  const t = useTranslations('feePlan');
  const { text, unit } = typedDiscount(value);
  return (
    <>
      <span dir="ltr">{text}</span> {unit === 'RATE' ? t('rules.rate') : t('rules.amount')}
    </>
  );
}
