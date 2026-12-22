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
  Card,
  MatriculeText,
  OtherEstablishmentBadge,
  PersonName,
  PhoneText,
  PrimaryBadge,
  StatusBadge,
} from './bits';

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
    <dl
      data-testid="family-facts"
      className="grid gap-x-5 gap-y-3 border-t border-gray-200 pt-4 sm:grid-cols-3 dark:border-gray-800"
    >
      {facts.map(([key, label, value]) => (
        <div key={key} className="min-w-0">
          <dt className="text-sm text-gray-600 dark:text-gray-400">{label}</dt>
          <dd
            data-testid={`fact-${key}`}
            className="text-base font-medium text-gray-800 dark:text-white/90"
          >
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
    <Card
      title={t('fam.guardians', { n: family.guardians.length })}
      testId="guardians-card"
      actions={
        canAdd && (
          <Button
            variant="outline"
            className="h-11"
            disabled={atLimit}
            aria-describedby={atLimit ? 'guardian-limit' : undefined}
            onClick={handlers.onAdd}
            data-testid="guardian-add"
          >
            <PlusIcon />
            {t('fam.addGuardian')}
          </Button>
        )
      }
    >
      {canAdd && atLimit && (
        <p
          id="guardian-limit"
          className="text-sm text-gray-600 dark:text-gray-400"
          data-testid="guardian-limit"
        >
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
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 px-3.5 py-3 text-sm dark:border-gray-800"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <PersonName names={g} order="natural" className="font-medium" />
                  {g.primary && <PrimaryBadge />}
                  {g.documentGaps.includes('NAME_AR') && (
                    <Badge color="warning" size="sm">
                      {t('fam.nameArMissing')}
                    </Badge>
                  )}
                  {g.documentGaps.includes('PHONE') && (
                    <Badge color="warning" size="sm">
                      {t('gap.PHONE')}
                    </Badge>
                  )}
                  {g.documentGaps.includes('NAME_FR') && (
                    <Badge color="warning" size="sm">
                      {t('fam.nameFrMissing')}
                    </Badge>
                  )}
                </span>
                <span className="text-gray-600 dark:text-gray-400">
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
                  <span className="text-gray-600 dark:text-gray-400">
                    {t('f.secondPhone')} : <PhoneText phone={g.secondPhone} link />
                  </span>
                )}
                {g.email && (
                  <span className="text-start break-all text-gray-600 dark:text-gray-400">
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
    </Card>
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
            size="icon-lg"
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
        <span className={cn(refused && 'text-gray-500 dark:text-gray-400')}>{label}</span>
        {refused && (
          <span className="text-xs font-normal text-gray-600 dark:text-gray-400">{refused}</span>
        )}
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
  const row =
    'flex items-center justify-between gap-3 rounded-xl border border-gray-200 px-3.5 py-3 text-sm dark:border-gray-800';
  return (
    <Card title={t('fam.children')} testId="children-card">
      {family.children.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">{t('fam.noChildren')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {family.children.map((c, i) => {
            const text = (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2 font-medium text-gray-800 dark:text-white/90">
                  <PersonName names={c} order="natural" />
                  {c.inScope ? (
                    c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />
                  ) : (
                    <OtherEstablishmentBadge />
                  )}
                </span>
                <span className="text-gray-600 dark:text-gray-400">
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
                      'outline-none hover:bg-gray-50 focus-visible:shadow-focus-ring dark:hover:bg-white/3',
                    )}
                  >
                    {text}
                    <ChevronRightIcon
                      aria-hidden
                      className="size-5 shrink-0 text-gray-500 rtl:rotate-180"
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
    </Card>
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
    <Card
      title={t('fam.address')}
      testId="address-card"
      actions={
        onEdit && (
          <Button variant="outline" className="h-11" onClick={onEdit} data-testid="address-edit">
            <PencilIcon />
            {t('common.edit')}
          </Button>
        )
      }
    >
      <p dir="auto" className="text-sm whitespace-pre-line" data-testid="family-address">
        {address ?? t('fam.noAddress')}
      </p>
    </Card>
  );
}
