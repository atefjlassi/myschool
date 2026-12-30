import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export function EditButton({
  name,
  onClick,
  disabled,
  testId,
  inline = false,
}: {
  name: string;
  onClick: () => void;
  disabled: boolean;
  testId: string;
  /** Under a text, aligned with it. */
  inline?: boolean;
}) {
  const t = useTranslations('feePlan');
  return (
    <Button
      variant={inline ? 'link' : 'outline'}
      size="sm"
      className={inline ? 'px-0 max-md:px-0' : undefined}
      onClick={onClick}
      disabled={disabled}
      aria-label={t('editNamed', { name })}
      data-testid={testId}
    >
      {t('edit')}
    </Button>
  );
}
