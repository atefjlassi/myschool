import { CheckIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

const STEPS = ['file', 'check', 'report'] as const;
export type ImportStep = (typeof STEPS)[number];

/** Fichier, Vérification, Rapport. */
export function ImportSteps({ current }: { current: ImportStep }) {
  const t = useTranslations('import');
  const at = STEPS.indexOf(current);
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-2" aria-label={t('steps.label')}>
      {STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === at ? 'step' : undefined}
          className="flex items-center gap-2 text-muted-foreground not-first:before:me-1 not-first:before:h-px not-first:before:w-8 not-first:before:bg-border aria-[current=step]:font-medium aria-[current=step]:text-foreground max-sm:not-first:before:w-3"
        >
          <span
            aria-hidden
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-full border text-xs tabular-nums',
              i < at && 'border-success text-success',
              i === at && 'border-primary bg-primary text-primary-foreground',
            )}
          >
            {i < at ? <CheckIcon className="size-3.5" /> : i + 1}
          </span>
          {t(`steps.${step}`)}
        </li>
      ))}
    </ol>
  );
}
