'use client';

import {
  EllipsisIcon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  StarIcon,
  Trash2Icon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { displayName, establishmentName } from '../names';
import type { FamilyDetail, Guardian } from '../types';
import { MAX_GUARDIANS } from '../types';
import { PhoneText } from './bits';
import { ChildRow } from './ChildRow';
import { GuardianRow } from './GuardianRow';
import { Facts } from '@/components/Facts';
import { Section } from '@/components/Section';

/** Active children, main phone and establishments under the family's name. */
export function FamilyFacts({ family, primary }: { family: FamilyDetail; primary?: Guardian }) {
  const t = useTranslations('students');
  const locale = useLocale();
  const establishments = [
    ...new Set(family.children.map((c) => establishmentName(c.establishment, locale))),
  ];
  return (
    <Facts
      testId="family-facts"
      facts={[
        { key: 'children', label: t('fam.activeChildren'), value: family.activeStudentCount },
        {
          key: 'phone',
          label: t('fam.mainPhone'),
          value: primary?.phone ? <PhoneText phone={primary.phone} /> : t('common.none'),
        },
        {
          key: 'establishments',
          label: t('fam.establishments', { n: establishments.length }),
          plain: establishments.length > 0,
          value:
            establishments.length > 0 ? (
              <span className="flex flex-wrap gap-x-6">
                {establishments.map((name) => (
                  <span key={name}>{name}</span>
                ))}
              </span>
            ) : (
              t('common.none')
            ),
        },
      ]}
    />
  );
}

export type GuardianHandlers = {
  onAdd: () => void;
  onEdit: (guardian: Guardian) => void;
  onMakePrimary: (guardian: Guardian) => void;
  onRemove: (guardian: Guardian) => void;
};

/** Guardians (n/4): who they are, a call button, and one menu for the rest. */
export function Guardians({
  family,
  handlers,
}: {
  family: FamilyDetail;
  handlers: GuardianHandlers;
}) {
  const t = useTranslations('students');
  const canAdd = family.allowedActions.includes('ADD_GUARDIAN');
  const atLimit = family.guardians.length >= MAX_GUARDIANS;
  return (
    <Section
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
      <ul className="flex flex-col divide-y">
        {family.guardians.map((g) => (
          <GuardianRow
            key={g.id}
            testId="guardian-row"
            guardian={g}
            email={g.email}
            badges={
              <>
                {g.documentGaps.includes('NAME_AR') && (
                  <Badge variant="warning">{t('fam.nameArMissing')}</Badge>
                )}
                {g.documentGaps.includes('PHONE') && (
                  <Badge variant="warning">{t('gap.PHONE')}</Badge>
                )}
                {g.documentGaps.includes('NAME_FR') && (
                  <Badge variant="warning">{t('fam.nameFrMissing')}</Badge>
                )}
              </>
            }
            menu={<GuardianMenu family={family} guardian={g} handlers={handlers} />}
          />
        ))}
      </ul>
    </Section>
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

/** Children of the family; one of another establishment is not a link. */
export function Children({
  family,
  showEstablishment,
}: {
  family: FamilyDetail;
  showEstablishment: boolean;
}) {
  const t = useTranslations('students');
  return (
    <Section title={t('fam.children')} testId="children-card">
      {family.children.length === 0 ? (
        <p className="text-muted-foreground">{t('fam.noChildren')}</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {family.children.map((c, i) => (
            <ChildRow
              key={c.id ?? `out-${i}`}
              child={c}
              showEstablishment={showEstablishment}
              testId={c.inScope ? 'child-in-scope' : 'child-out-of-scope'}
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

export function Address({
  address,
  onEdit,
}: {
  address?: string | null;
  /** Absent when the caller cannot edit it. */
  onEdit?: () => void;
}) {
  const t = useTranslations('students');
  return (
    <Section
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
    </Section>
  );
}
