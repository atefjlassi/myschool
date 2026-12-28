import { Button } from '@/components/ui/button';

export function LineButton({
  label,
  name,
  disabled,
  onClick,
  testId,
}: {
  label: string;
  /** For screen readers: the same word is on several lines. */
  name: string;
  disabled: boolean;
  onClick: () => void;
  testId: string;
}) {
  return (
    <Button
      variant="link"
      size="sm"
      className="px-0 max-md:px-0"
      aria-label={name}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
    >
      {label}
    </Button>
  );
}
