'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Notice } from '@/components/Notice';
import type { StaffAccess } from '@/features/staff/types';
import type { teacherClassNames } from '../actions';

/**
 * F-111 AC-17: the classes that go when these accesses stop. Nothing without a `TEACHER` access, or without a class.
 * They are read when the question is asked, so the number is the one of now.
 */
export function ClassesGone({
  tenantId,
  userId,
  accesses,
  load,
}: {
  tenantId: string;
  userId: string;
  accesses: readonly StaffAccess[];
  load: typeof teacherClassNames;
}) {
  const t = useTranslations('teaching.gone');
  const format = useFormatter();
  const schools = accesses
    .flatMap((a) => (a.role === 'TEACHER' && a.establishment ? [a.establishment.id] : []))
    .join(',');
  /** `undefined`: not read yet; `null`: could not be read. */
  const [names, setNames] = useState<string[] | null | undefined>(undefined);
  useEffect(() => {
    if (!schools) return;
    let current = true;
    load(tenantId, userId, schools.split(',')).then(
      (found) => current && setNames(found),
      () => current && setNames(null),
    );
    return () => {
      current = false;
    };
  }, [tenantId, userId, schools, load]);

  if (!schools || names?.length === 0) return null;
  return (
    <Notice tone="warning" role="status" testId="classes-gone">
      <span>
        {names === undefined
          ? t('loading')
          : names === null
            ? t('unknown')
            : t.rich('text', {
                n: names.length,
                list: () =>
                  format.list(
                    names.map((name, i) => (
                      <bdi key={i} dir="ltr">
                        {name}
                      </bdi>
                    )),
                  ),
              })}
        {names !== undefined && ` ${t('again')}`}
      </span>
    </Notice>
  );
}
