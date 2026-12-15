import { useTranslations } from 'next-intl';
import type { SystemInfo } from './data';

type Props = { info: SystemInfo; error?: never } | { info?: never; error: true };

/** Presentational: backend name + version (shell footer line), or an error state. */
export function SystemInfoCard(props: Props) {
  const t = useTranslations('system');
  if (props.error) {
    return (
      <p role="alert" className="text-start text-xs text-destructive">
        {t('unavailable')}
      </p>
    );
  }

  const { name, version } = props.info;
  return (
    <dl
      aria-label={t('label')}
      className="flex flex-wrap gap-x-2 text-start text-xs text-muted-foreground"
    >
      <dt>{t('backend')}</dt>
      <dd data-testid="system-name">{name}</dd>
      <dt>{t('version')}</dt>
      <dd data-testid="system-version" className="font-mono" dir="ltr">
        {version}
      </dd>
    </dl>
  );
}
