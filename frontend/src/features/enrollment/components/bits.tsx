import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { label } from '@/features/setup/catalog-label';
import { cn } from '@/lib/utils';
import { placesOf } from '../places';
import type { ClassOverviewClass, CurrentEnrollment } from '../types';

/** A class name ("7B2") reads left to right in both languages. */
export function ClassName({ name, className }: { name: string; className?: string }) {
  return (
    <bdi dir="ltr" className={className}>
      {name}
    </bdi>
  );
}

export function WithoutClassBadge() {
  const t = useTranslations('enrollment');
  return (
    <Badge color="warning" size="sm" data-testid="badge-without-class">
      {t('withoutClass')}
    </Badge>
  );
}

/**
 * Class of a student this year: "7B2"; at a level only, the level and "Sans classe"; else
 * "Non inscrit" (or nothing with `quiet`, beside a name).
 */
export function EnrollmentText({
  enrollment,
  quiet = false,
}: {
  enrollment?: CurrentEnrollment | null;
  quiet?: boolean;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  if (!enrollment) {
    if (quiet) return null;
    return (
      <span className="text-gray-600 dark:text-gray-400" data-testid="not-enrolled">
        {t('notEnrolled')}
      </span>
    );
  }
  if (enrollment.schoolClass) {
    return <ClassName name={enrollment.schoolClass.name} />;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {label(enrollment.level, locale)}
      <WithoutClassBadge />
    </span>
  );
}

/** Places left, "Complète", or how many students are over. */
export function PlacesBadge({ schoolClass }: { schoolClass: ClassOverviewClass }) {
  const t = useTranslations('enrollment');
  const places = placesOf(schoolClass);
  if (places.kind === 'unlimited') {
    return (
      <span className="text-sm text-gray-600 dark:text-gray-400">{t('places.unlimited')}</span>
    );
  }
  return (
    <Badge color={places.kind === 'free' ? 'success' : 'warning'} size="sm">
      {places.kind === 'free'
        ? t('places.free', { n: places.n })
        : places.kind === 'full'
          ? t('places.full')
          : t('places.over', { n: places.n })}
    </Badge>
  );
}

/** "24 / 30" and a bar; the bar is decorative, the numbers say it all. */
export function Occupancy({ schoolClass }: { schoolClass: ClassOverviewClass }) {
  const { studentCount, capacity } = schoolClass;
  if (typeof capacity !== 'number') {
    return <span className="tabular-nums">{studentCount}</span>;
  }
  const places = placesOf(schoolClass);
  return (
    <span className="flex items-center gap-3">
      <bdi dir="ltr" className="min-w-16 whitespace-nowrap tabular-nums">
        {studentCount} / {capacity}
      </bdi>
      <span
        aria-hidden
        className="hidden h-1.5 w-28 overflow-hidden rounded-full bg-gray-100 sm:block dark:bg-white/10"
      >
        <span
          className={cn(
            'block h-full rounded-full',
            places.kind === 'free' ? 'bg-brand-500' : 'bg-amber-500',
          )}
          style={{ width: `${Math.min(100, (studentCount / capacity) * 100)}%` }}
        />
      </span>
    </span>
  );
}
