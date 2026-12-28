import { ChevronRightIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SectionCard } from '@/components/SectionCard';
import { SectionIcon } from '@/features/shell/SectionIcon';
import { Link } from '@/i18n/navigation';

type Section = 'students' | 'families' | 'classes';

/** `null` / `undefined`: not loaded. */
export function SchoolFigures({
  academicYearLabel,
  counts,
}: {
  academicYearLabel: string | null;
  counts: Record<Section, number | null | undefined>;
}) {
  const t = useTranslations('home');
  return (
    <SectionCard
      testId="home-school"
      title={t('school')}
      description={
        academicYearLabel && t('schoolYear', { year: `\u2066${academicYearLabel}\u2069` })
      }
    >
      <ul className="-mx-2 -mb-2">
        {(['students', 'families', 'classes'] as const).map((section) => (
          <li key={section}>
            <Link
              href={`/${section}`}
              className="flex items-center gap-3 rounded-lg px-2 py-3 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <SectionIcon section={section} />
              <span className="flex-1">{t(section)}</span>
              <span
                className="text-xl font-semibold tabular-nums"
                data-testid={`home-count-${section}`}
              >
                {counts[section] ?? '—'}
              </span>
              <ChevronRightIcon
                aria-hidden
                className="size-4 text-muted-foreground rtl:rotate-180"
              />
            </Link>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
