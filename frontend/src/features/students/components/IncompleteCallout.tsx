'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { WarningCallout } from '@/components/WarningCallout';
import type { DocumentGap } from '../types';

export type GapGroup = { who: 'student' | { guardian: number }; gaps: DocumentGap[] };

/**
 * "Fiche incomplète pour les documents officiels" (AC-6, design §3.3/§3.4): never blocks.
 * `role="note"` (from `WarningCallout`), so it is not re-announced on each keystroke.
 */
export function IncompleteCallout({
  groups,
  showCanSave = false,
  action,
  testId = 'incomplete-callout',
}: {
  groups: GapGroup[];
  showCanSave?: boolean;
  action?: ReactNode;
  testId?: string;
}) {
  const t = useTranslations('students');
  const items = groups.flatMap((g) =>
    g.gaps.map((gap) => {
      const msg = t(
        gap === 'NAME_FR'
          ? 'warn.nameFr'
          : gap === 'NAME_AR'
            ? 'warn.nameAr'
            : gap === 'BIRTH_DATE'
              ? 'warn.birthDate'
              : gap === 'GENDER'
                ? 'warn.gender'
                : 'warn.phone',
      );
      if (g.who === 'student') return t('warn.student', { msg });
      return g.who.guardian === 1
        ? t('warn.primary', { msg })
        : t('warn.guardian', { n: g.who.guardian, msg });
    }),
  );
  if (items.length === 0) return null;
  return (
    <WarningCallout testId={testId}>
      <strong className="font-medium">{t('warn.title')}</strong>
      <ul className="list-disc ps-5">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {showCanSave && <span>{t('warn.canSave')}</span>}
      {action}
    </WarningCallout>
  );
}
