'use client';

import {
  ChevronRightIcon,
  EllipsisIcon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  StarIcon,
  Trash2Icon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { displayName, establishmentName, otherName, scriptAttrs } from '../names';
import type { FamilyDetail, Guardian } from '../types';
import { MAX_GUARDIANS } from '../types';
import {
  CallLink,
  MatriculeText,
  OtherEstablishmentBadge,
  PersonName,
  PhoneText,
  PrimaryBadge,
  StatusBadge,
} from './bits';
import { SectionCard } from '@/components/SectionCard';

/** Active children, main phone and establishments under the family's name. */
export function FamilyFacts({ family, primary }: { family: FamilyDetail; primary?: Guardian }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const establishments = [
    ...new Set(family.children.map((c) => establishmentName(c.establishment, locale))),
  ];
  const facts: Array<[string, string, ReactNode]> = [
    ['children', t('fam.activeChildren'), family.activeStudentCount],
    [
      'phone',
      t('fam.mainPhone'),
      primary?.phone ? <PhoneText key="phone" phone={primary.phone} /> : t('common.none'),
    ],
    [
      'establishments',
      t('fam.establishments', { n: establishments.length }),
      establishments.length > 0
        ? establishments.map((name) => (
            <span key={name} className="block">
              {name}
            </span>
          ))
        : t('common.none'),
    ],
  ];
  return (
    <dl data-testid="family-facts" className="flex flex-wrap gap-x-10 gap-y-2 text-sm">
      {facts.map(([key, label, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd data-testid={`fact-${key}`} className="font-medium">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type GuardianHandlers = {
  onAdd: () => void;
  onEdit: (guardian: Guardian) => void;
  onMakePrimary: (guardian: Guardian) => void;
  onRemove: (guardian: Guardian) => void;
};

/** Guardians (n/4): who they are, a call button, and one menu for the rest. */
export function GuardiansCard({
  family,
  handlers,
}: {
  family: FamilyDetail;
  handlers: GuardianHandlers;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const canAdd = family.allowedActions.includes('ADD_GUARDIAN');
  const atLimit = family.guardians.length >= MAX_GUARDIANS;
  return (
    <SectionCard
      title={t('fam.guardians', { n: family.guardians.length })}
      testId="guardians-card"
      actions={
        canAdd && (
          <Button
            variant="outline"
            disabled={atLimit}
            aria-describedby={atLimit ? 'guardian-limit' : undefined}
            onClick={handlers.onAdd}
            data-testid="guardian-add"
          >
            <PlusIcon data-icon="inline-start" />
            {t('fam.addGuardian')}
          </Button>
        )
      }
    >
      {canAdd && atLimit && (
        <p id="guardian-limit" className="text-muted-foreground" data-testid="guardian-limit">
          {t('fam.limitReached')}
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {family.guardians.map((g) => {
          const other = otherName(g, locale, 'natural');
          return (
            <li
              key={g.id}
              data-testid="guardian-row"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <PersonName names={g} order="natural" className="font-medium" />
                  {g.primary && <PrimaryBadge />}
                  {g.documentGaps.includes('NAME_AR') && (
                    <Badge variant="warning">{t('fam.nameArMissing')}</Badge>
                  )}
                  {g.documentGaps.includes('PHONE') && (
                    <Badge variant="warning">{t('gap.PHONE')}</Badge>
                  )}
                  {g.documentGaps.includes('NAME_FR') && (
                    <Badge variant="warning">{t('fam.nameFrMissing')}</Badge>
                  )}
                </span>
                <span className="text-muted-foreground">
                  {t(`rel.${g.relationship}`)}
                  {other && (
                    <>
                      {' · '}
                      <bdi {...scriptAttrs(other.script)} className="meta-line-lg">
                        {other.text}
                      </bdi>
                    </>
                  )}
                </span>
                {g.secondPhone && (
                  <span className="text-muted-foreground">
                    {t('f.secondPhone')} : <PhoneText phone={g.secondPhone} link />
                  </span>
                )}
                {g.email && (
                  <span className="text-start break-all text-muted-foreground">
                    <bdi dir="ltr">{g.email}</bdi>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <CallLink phone={g.phone} />
                <GuardianMenu family={family} guardian={g} handlers={handlers} />
              </div>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}

/**
 * "…" menu of a guardian. An action the rules refuse (AC-14, AC-15) stays listed, disabled, with
 * the reason under it.
 */
function GuardianMenu({
  family,
  guardian,
  handlers,
}: {
  family: FamilyDetail;
  guardian: Guardian;
  handlers: GuardianHandlers;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const can = (a: FamilyDetail['allowedActions'][number]) => family.allowedActions.includes(a);
  const items = [
    can('EDIT_GUARDIAN') && (
      <MenuAction
        key="edit"
        icon={PencilIcon}
        label={t('common.edit')}
        onSelect={() => handlers.onEdit(guardian)}
        testId="guardian-edit"
      />
    ),
    can('SET_PRIMARY_GUARDIAN') && !guardian.primary && (
      <MenuAction
        key="primary"
        icon={StarIcon}
        label={t('fam.makePrimary')}
        refused={guardian.phone ? undefined : t('fam.makePrimaryNoPhone')}
        onSelect={() => handlers.onMakePrimary(guardian)}
        testId="guardian-make-primary"
      />
    ),
    can('REMOVE_GUARDIAN') && family.guardians.length > 1 && (
      <MenuAction
        key="remove"
        icon={Trash2Icon}
        label={t('fam.remove')}
        refused={guardian.primary ? t('fam.primaryCannotRemove') : undefined}
        destructive
        onSelect={() => handlers.onRemove(guardian)}
        testId="guardian-remove"
      />
    ),
  ].filter(Boolean);
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-label={t('fam.guardianActions', {
              name: displayName(guardian, locale, 'natural').text,
            })}
            data-testid="guardian-menu"
          >
            <EllipsisIcon />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-64">
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MenuAction({
  icon: Icon,
  label,
  refused,
  destructive = false,
  onSelect,
  testId,
}: {
  icon: LucideIcon;
  label: string;
  /** Why the action is not possible; disables it. */
  refused?: string;
  destructive?: boolean;
  onSelect: () => void;
  testId: string;
}) {
  return (
    <DropdownMenuItem
      disabled={!!refused}
      variant={destructive && !refused ? 'destructive' : 'default'}
      onClick={onSelect}
      data-testid={testId}
      className={cn(refused && 'items-start data-disabled:opacity-100')}
    >
      <Icon />
      <span className="flex flex-col gap-0.5">
        <span className={cn(refused && 'text-muted-foreground')}>{label}</span>
        {refused && <span className="text-xs font-normal text-muted-foreground">{refused}</span>}
      </span>
    </DropdownMenuItem>
  );
}

/** One card per child; a child of another establishment is not a link (AC-28). */
export function ChildrenCard({
  family,
  showEstablishment,
}: {
  family: FamilyDetail;
  showEstablishment: boolean;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const row = 'flex items-center justify-between gap-3 rounded-lg border p-3';
  return (
    <SectionCard title={t('fam.children')} testId="children-card">
      {family.children.length === 0 ? (
        <p className="text-muted-foreground">{t('fam.noChildren')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {family.children.map((c, i) => {
            const text = (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  <PersonName names={c} order="natural" />
                  {c.inScope ? (
                    c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />
                  ) : (
                    <OtherEstablishmentBadge />
                  )}
                </span>
                <span className="text-muted-foreground">
                  {c.inScope && <MatriculeText value={c.matricule} />}
                  {c.currentEnrollment && (
                    <>
                      {' · '}
                      <EnrollmentText enrollment={c.currentEnrollment} />
                    </>
                  )}
                  {c.inScope && showEstablishment && ' · '}
                  {(showEstablishment || !c.inScope) && establishmentName(c.establishment, locale)}
                </span>
              </span>
            );
            return (
              <li
                key={c.id ?? `out-${i}`}
                data-testid={c.inScope ? 'child-in-scope' : 'child-out-of-scope'}
              >
                {c.inScope && c.id ? (
                  <Link
                    href={`/students/${c.id}`}
                    prefetch={false}
                    className={cn(
                      row,
                      'outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50',
                    )}
                  >
                    {text}
                    <ChevronRightIcon
                      aria-hidden
                      className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                    />
                  </Link>
                ) : (
                  <div className={row}>{text}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

export function AddressCard({
  address,
  onEdit,
}: {
  address?: string | null;
  /** Absent when the caller cannot edit it. */
  onEdit?: () => void;
}) {
  const t = useTranslations('students');
  return (
    <SectionCard
      title={t('fam.address')}
      testId="address-card"
      actions={
        onEdit && (
          <Button variant="outline" onClick={onEdit} data-testid="address-edit">
            <PencilIcon data-icon="inline-start" />
            {t('common.edit')}
          </Button>
        )
      }
    >
      <p dir="auto" className="whitespace-pre-line" data-testid="family-address">
        {address ?? t('fam.noAddress')}
      </p>
    </SectionCard>
  );
}
