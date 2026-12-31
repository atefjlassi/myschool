'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Notice } from '@/components/Notice';
import { Section } from '@/components/Section';
import { ListPager } from '@/features/students/components/ListPager';
import { formatDateTime } from '@/lib/dates';
import type { StaffHistoryEvent, StaffHistoryPage } from '../types';
import { AccessLine, usePlaceName } from './bits';

/** Historique of a person (AC-30): when, who, what, with the role and the school of that time. */
export function StaffHistory({
  data,
  userId,
  showPlaces,
}: {
  /** Null when it could not be loaded: the rest of the page still works. */
  data: StaffHistoryPage | null;
  userId: string;
  showPlaces: boolean;
}) {
  const t = useTranslations('staff.history');
  const locale = useLocale();
  return (
    <Section title={t('title')} testId="staff-history">
      {data === null ? (
        <Notice tone="destructive" role="alert">
          {t('loadError')}
        </Notice>
      ) : data.page.totalElements === 0 ? (
        <p className="text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <ol className="divide-y border-t">
            {data.content.map((event, i) => (
              <li
                key={`${event.occurredAt}-${i}`}
                className="flex gap-x-6 gap-y-1 py-3 max-sm:flex-col"
                data-testid="history-event"
              >
                <time
                  dateTime={event.occurredAt}
                  className="shrink-0 text-muted-foreground tabular-nums"
                >
                  {formatDateTime(event.occurredAt, locale)}
                </time>
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span>
                    <What event={event} />
                  </span>
                  <AccessLine access={event.access} showPlace={showPlaces} />
                </span>
              </li>
            ))}
          </ol>
          <ListPager
            page={data.page}
            hrefFor={(page) => `/settings/staff/${userId}${page > 0 ? `?page=${page}` : ''}`}
          />
        </>
      )}
    </Section>
  );
}

function What({ event }: { event: StaffHistoryEvent }) {
  const t = useTranslations('staff.history');
  const tRoles = useTranslations('roles');
  const placeName = usePlaceName();
  const values = {
    who: event.actor.displayName ?? t('former'),
    b: (chunks: ReactNode) => <bdi className="font-medium">{chunks}</bdi>,
  };
  const { previous, access } = event;
  if (event.action !== 'ACCESS_CHANGED' || !previous) {
    return t.rich(`action.${event.action}`, values);
  }
  const school = (a: typeof access) => placeName(a.establishment);
  const sameRole = previous.role === access.role;
  const samePlace = previous.establishment?.id === access.establishment?.id;
  const [key, from, to] = sameRole
    ? (['changedSchool', school(previous), school(access)] as const)
    : samePlace
      ? (['changedRole', tRoles(previous.role), tRoles(access.role)] as const)
      : ([
          'changedBoth',
          `${tRoles(previous.role)}, ${school(previous)}`,
          `${tRoles(access.role)}, ${school(access)}`,
        ] as const);
  return t.rich(key, { ...values, from, to, i: (chunks) => <bdi>{chunks}</bdi> });
}
