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
    <ol className="flex flex-wrap gap-2" aria-label={t('steps.label')}>
      {STEPS.map((step, i) => (
        <li
          key={step}
          aria-current={i === at ? 'step' : undefined}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium',
            i < at && 'bg-green-50 text-green-800 dark:bg-green-500/12 dark:text-green-400',
            i === at && 'bg-brand-50 text-brand-600 dark:bg-brand-500/12 dark:text-brand-400',
            i > at && 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-400',
          )}
        >
          {i < at ? <CheckIcon aria-hidden className="size-4" /> : <span>{i + 1}.</span>}
          {t(`steps.${step}`)}
        </li>
      ))}
    </ol>
  );
}
