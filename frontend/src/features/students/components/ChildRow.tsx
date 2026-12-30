import { useLocale } from 'next-intl';
import { EnrollmentText } from '@/features/enrollment/components/bits';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { Link } from '@/i18n/navigation';
import { establishmentName, initials } from '../names';
import type { StudentDetail } from '../types';
import { MatriculeText, OtherEstablishmentBadge, PersonName, StatusBadge } from './bits';

type Child = StudentDetail['family']['siblings'][number];

/** A brother, a sister or a child of the family. Outside the user's schools, only the name. */
export function ChildRow({
  child: c,
  showEstablishment,
  testId,
}: {
  child: Child;
  showEstablishment: boolean;
  testId: string;
}) {
  const locale = useLocale();
  return (
    <li data-testid={testId} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <LevelDisc level={c.currentEnrollment?.level.shortCode}>{initials(c, locale)}</LevelDisc>
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          {c.inScope && c.id ? (
            <Link
              href={`/students/${c.id}`}
              prefetch={false}
              className="inline-flex items-center font-medium text-link max-md:min-h-11"
            >
              <PersonName names={c} order="natural" />
            </Link>
          ) : (
            <PersonName names={c} order="natural" className="font-medium" />
          )}
          {c.currentEnrollment && <EnrollmentText enrollment={c.currentEnrollment} />}
          {c.inScope ? (
            c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />
          ) : (
            <OtherEstablishmentBadge />
          )}
        </span>
        <span className="flex flex-wrap gap-x-3 text-muted-foreground">
          {c.inScope && <MatriculeText value={c.matricule} />}
          {(showEstablishment || !c.inScope) && (
            <span>{establishmentName(c.establishment, locale)}</span>
          )}
        </span>
      </div>
    </li>
  );
}
