import { LastPayments } from '@/features/payments/components/FamilyMoney';
import type { FamilyMoney } from '@/features/payments/data';
import type { FamilyFeesData } from '../student-data';
import { type FamilyFeeActions, StaffCard } from './StaffCard';

/** Beside the guardians: the last payments and the staff mark. */
export function FamilyMoneySide({
  tenantId,
  familyId,
  data,
  money,
  actions,
}: {
  tenantId: string;
  familyId: string;
  data: FamilyFeesData;
  money?: Pick<FamilyMoney, 'payments' | 'refunds'> | null;
  actions: FamilyFeeActions;
}) {
  const { children, balances = [] } = data.fees;
  if (children.length === 0 && balances.length === 0) return null;
  return (
    <>
      {money && (
        <LastPayments
          payments={money.payments}
          refunds={money.refunds}
          showSchool={balances.length > 1}
        />
      )}
      {children.length > 0 && (
        <StaffCard tenantId={tenantId} familyId={familyId} data={data} actions={actions} />
      )}
    </>
  );
}
