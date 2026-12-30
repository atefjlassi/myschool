import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { label } from '@/features/setup/catalog-label';
import { Link } from '@/i18n/navigation';
import { tint } from '@/lib/tint';
import { cn } from '@/lib/utils';
import { levelHue } from '../level-hue';
import { placesOf } from '../places';
import type { ClassOverviewClass, ClassOverviewLevel } from '../types';
import { ClassName } from './bits';
import { LevelDisc } from './LevelDisc';

/** A level and its classes side by side, so that the whole school fits on one screen. */
export function LevelRow({
  level,
  hrefFor,
  place,
}: {
  level: ClassOverviewLevel;
  hrefFor: (classId: string) => string;
  /** The button that places the students without a class. */
  place: ReactNode;
}) {
  const t = useTranslations('enrollment');
  const locale = useLocale();
  const hue = levelHue(level.level.shortCode);
  return (
    <li
      style={hue === null ? undefined : tint(hue)}
      className="grid items-center gap-x-6 gap-y-3 py-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:py-2.5"
      data-testid={`level-${level.level.shortCode}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <LevelDisc level={level.level.shortCode}>{level.level.shortCode}</LevelDisc>
        <h2 className="min-w-0 flex-1 text-base font-medium">{label(level.level, locale)}</h2>
        {level.withoutClassCount > 0 && (
          <div className="flex w-full flex-wrap items-center gap-2 ps-12">
            <Badge variant="warning" data-testid="level-without-class">
              {t('withoutClassCount', { n: level.withoutClassCount })}
            </Badge>
            {place}
          </div>
        )}
      </div>
      {level.classes.length === 0 ? (
        <p className="text-muted-foreground">{t('classes.none')}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
          {level.classes.map((c) => (
            <li key={c.id} data-testid="class-row">
              <ClassTile schoolClass={c} href={hrefFor(c.id)} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ClassTile({ schoolClass: c, href }: { schoolClass: ClassOverviewClass; href: string }) {
  const t = useTranslations('enrollment');
  const places = placesOf(c);
  const attention = places.kind === 'full' || places.kind === 'over';
  return (
    <Link
      href={href}
      prefetch={false}
      className="flex h-full flex-col gap-1 rounded-lg border bg-card px-3 py-1.5 outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      data-testid={`class-link-${c.name}`}
    >
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">
          <ClassName name={c.name} />
        </span>
        <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
          {typeof c.capacity === 'number' ? `${c.studentCount} / ${c.capacity}` : c.studentCount}
        </bdi>
      </span>
      <span className="flex items-center gap-3">
        {typeof c.capacity === 'number' && (
          <Progress
            aria-hidden
            locale="fr"
            value={Math.min(100, (c.studentCount / c.capacity) * 100)}
            className={cn(
              'min-w-6 flex-1 **:data-[slot=progress-indicator]:animate-write',
              attention
                ? '**:data-[slot=progress-indicator]:bg-warning'
                : '**:data-[slot=progress-indicator]:bg-tint-line',
            )}
          />
        )}
        <span
          className={cn(
            'text-xs',
            attention ? 'font-medium text-warning' : 'text-muted-foreground',
          )}
        >
          {places.kind === 'unlimited'
            ? t('places.unlimited')
            : places.kind === 'full'
              ? t('places.full')
              : places.kind === 'free'
                ? t('places.free', { n: places.n })
                : t('places.over', { n: places.n })}
        </span>
      </span>
    </Link>
  );
}
