'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { MembershipRole } from '@/features/me/data';
import { tint } from '@/lib/tint';
import { cn } from '@/lib/utils';
import type { Access, StaffMember } from '../types';

/** Name of a place in the language of the page. */
export function usePlaceName() {
  const t = useTranslations('staff');
  const locale = useLocale();
  return (school: Access['establishment']) =>
    school ? (locale === 'ar' && school.nameAr) || school.nameFr : t('allSchools');
}

/** Colour of a role on the staff pages (approved drawings of F-107). The role is always written too. */
const ROLE_HUES: Partial<Record<MembershipRole, number>> = {
  OWNER: 70,
  DIRECTOR: 300,
  SECRETARY: 240,
  ACCOUNTANT: 165,
  TEACHER: 92,
};

export function RoleBadge({ role }: { role: MembershipRole }) {
  const tRoles = useTranslations('roles');
  return (
    <span
      style={tint(ROLE_HUES[role] ?? 210)}
      className="inline-flex h-5 shrink-0 items-center rounded-full bg-tint px-2 text-xs font-medium whitespace-nowrap text-tint-foreground"
    >
      {tRoles(role)}
    </span>
  );
}

/** Role and place. With one school in the organization, the role says everything. */
export function AccessLine({ access, showPlace }: { access: Access; showPlace: boolean }) {
  const placeName = usePlaceName();
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <RoleBadge role={access.role} />
      {showPlace && <bdi>{placeName(access.establishment)}</bdi>}
    </span>
  );
}

export function AccessLines({
  accesses,
  showPlace,
  className,
}: {
  accesses: readonly Access[];
  showPlace: boolean;
  className?: string;
}) {
  return (
    <ul className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      {accesses.map((a) => (
        <li key={`${a.role}-${a.establishment?.id ?? 'all'}`}>
          <AccessLine access={a} showPlace={showPlace} />
        </li>
      ))}
    </ul>
  );
}

/** The typed name, else the e-mail (AC-1). */
export const shownName = (member: Pick<StaffMember, 'displayName' | 'email'>) =>
  member.displayName || member.email || '…';

/** For `t.rich`: a name keeps its own direction inside an Arabic sentence. */
export const nameTag = (chunks: ReactNode) => <bdi>{chunks}</bdi>;

/** An e-mail reads left to right, and stays at the start of its line in Arabic (hence the outer element). */
export function Email({ value, className }: { value?: string | null; className?: string }) {
  if (!value) return null;
  return (
    <span className={cn('break-all', className)}>
      <bdi dir="ltr">{value}</bdi>
    </span>
  );
}
