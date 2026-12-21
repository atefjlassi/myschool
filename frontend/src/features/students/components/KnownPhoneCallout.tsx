'use client';

import { InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { establishmentName, familyLastName } from '../names';
import type { FamilyLookupFamily, RelatedStudent } from '../types';
import { MatriculeText, OtherEstablishmentBadge, PersonName, StatusBadge } from './bits';

/** Children of a family as the lookup/sibling card show them (AC-8, AC-28 projection). */
export function RelatedChildren({ items }: { items: RelatedStudent[] }) {
  const locale = useLocale();
  return (
    <ul className="flex flex-col gap-1.5" data-testid="related-children">
      {items.map((c, i) => (
        <li
          key={c.id ?? `out-${i}`}
          data-testid={c.inScope ? 'child-in-scope' : 'child-out-of-scope'}
          className="flex flex-wrap items-center gap-2"
        >
          <PersonName names={c} />
          {c.inScope ? (
            <>
              <span className="text-gray-500">
                · <MatriculeText value={c.matricule} />
              </span>
              {c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />}
            </>
          ) : (
            <>
              <span className="text-gray-500">· {establishmentName(c.establishment, locale)}</span>
              <OtherEstablishmentBadge />
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Callout under a known phone (design §3.3, AC-8): "Ce numéro appartient à la Famille X", the
 * children visible to the caller (others as name + establishment), "Ajouter l'élève à cette
 * famille" / "Ce n'est pas cette famille". Dismissed, it turns amber with the one-phone rule.
 * Polite live region; it never moves focus.
 */
export function KnownPhoneCallout({
  family,
  dismissed,
  otherGuardiansTyped,
  onAdd,
  onDismiss,
  testId = 'known-phone',
}: {
  family: FamilyLookupFamily;
  dismissed: boolean;
  otherGuardiansTyped: boolean;
  onAdd: () => void;
  onDismiss: () => void;
  testId?: string;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const primary = family.guardians.find((g) => g.primary) ?? family.guardians[0];
  const name = t('familyName', { name: familyLastName(primary, locale) });
  if (dismissed) {
    return (
      <div
        role="status"
        data-testid={`${testId}-dismissed`}
        className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
      >
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
        <p>{t('known.notThisHelp')}</p>
      </div>
    );
  }
  return (
    <div
      role="status"
      data-testid={testId}
      className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200"
    >
      <p className="flex items-start gap-2 font-medium">
        <InfoIcon className="mt-0.5 size-4 shrink-0" />
        {t('known.title', { family: name })}
      </p>
      <div className="flex flex-col gap-1">
        <span>{t('known.children')}</span>
        {family.children.length > 0 ? (
          <RelatedChildren items={family.children} />
        ) : (
          <span>{t('known.noChild')}</span>
        )}
      </div>
      {otherGuardiansTyped && <p data-testid={`${testId}-discard`}>{t('known.discard')}</p>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" onClick={onAdd} data-testid={`${testId}-add`}>
          {t('known.add')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onDismiss}
          data-testid={`${testId}-not-this`}
        >
          {t('known.notThis')}
        </Button>
      </div>
    </div>
  );
}
