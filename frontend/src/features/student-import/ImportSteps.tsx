import { CheckIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';

const STEPS = ['file', 'check', 'report'] as const;
export type ImportStep = (typeof STEPS)[number];

/** Fichier, Vérification, Rapport. */
export function ImportSteps({ current }: { current: ImportStep }) {
  const t = useTranslations('import');
  const at = STEPS.indexOf(current);
  return (
    <ol className="flex flex-wrap gap-2" aria-label={t('steps.label')}>
      {STEPS.map((step, i) => (
        <li key={step} aria-current={i === at ? 'step' : undefined}>
          <Badge variant={i < at ? 'success' : i === at ? 'default' : 'secondary'}>
            {i < at ? <CheckIcon data-icon="inline-start" aria-hidden /> : <span>{i + 1}.</span>}
            {t(`steps.${step}`)}
          </Badge>
        </li>
      ))}
    </ol>
  );
}
