import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { label } from '@/features/setup/catalog-label';
import { tint } from '@/lib/tint';
import { cn } from '@/lib/utils';
import { levelHue } from '../level-hue';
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

/** The class of a student, in the colour of its level. */
export function ClassChip({ level, name }: { level: CurrentEnrollment['level']; name: string }) {
  const hue = levelHue(level.shortCode);
  return (
    <span
      style={hue === null ? undefined : tint(hue)}
      className={cn(
        'inline-block rounded-full px-2.5 py-0.5 font-semibold whitespace-nowrap',
        hue === null ? 'bg-muted text-foreground' : 'bg-tint text-tint-foreground',
      )}
    >
      <ClassName name={name} />
    </span>
  );
}

export function WithoutClassBadge() {
  const t = useTranslations('enrollment');
  return (
    <Badge variant="warning" data-testid="badge-without-class">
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
      <span className="text-muted-foreground" data-testid="not-enrolled">
        {t('notEnrolled')}
      </span>
    );
  }
  if (enrollment.schoolClass) {
    return <ClassChip level={enrollment.level} name={enrollment.schoolClass.name} />;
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
    return <span className="text-sm text-muted-foreground">{t('places.unlimited')}</span>;
  }
  return (
    <Badge variant={places.kind === 'free' ? 'success' : 'warning'}>
      {places.kind === 'free'
        ? t('places.free', { n: places.n })
        : places.kind === 'full'
          ? t('places.full')
          : t('places.over', { n: places.n })}
    </Badge>
  );
}
