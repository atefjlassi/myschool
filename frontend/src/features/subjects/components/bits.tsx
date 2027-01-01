import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { otherSubjectName, subjectName } from '../names';
import type { LevelSubjectState, SubjectNames } from '../types';

/** The name in the language of the page, then the other one: both print on the report card. */
export function SubjectName({ names, className }: { names: SubjectNames; className?: string }) {
  const locale = useLocale();
  const other = otherSubjectName(names, locale);
  return (
    <span className={cn('flex min-w-0 flex-col items-start leading-snug', className)}>
      <bdi className="max-w-full font-medium break-words">{subjectName(names, locale)}</bdi>
      <bdi
        lang={other.lang}
        dir={other.dir}
        className="max-w-full text-[0.8125rem] break-words text-muted-foreground"
      >
        {other.text}
      </bdi>
    </span>
  );
}

export function StateBadge({ state, missing }: { state: LevelSubjectState; missing: number }) {
  const t = useTranslations('subjects.state');
  const variant = state === 'COMPLETE' ? 'success' : state === 'INCOMPLETE' ? 'warning' : 'outline';
  return (
    <Badge variant={variant} data-testid="level-state">
      {state === 'INCOMPLETE' ? t('INCOMPLETE', { n: missing }) : t(state)}
    </Badge>
  );
}
