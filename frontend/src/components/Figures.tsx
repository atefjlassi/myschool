import { cn } from '@/lib/utils';

export type Figure = {
  key: string;
  label: string;
  value: number | string;
  /** Something to do when it is not zero. */
  attention?: boolean;
  testId?: string;
};

/** The numbers that sum up a page, in one row. */
export function Figures({ figures }: { figures: Figure[] }) {
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-4 sm:gap-x-12">
      {figures.map(({ key, label, value, attention, testId }) => (
        <div key={key} className="flex min-w-32 flex-col sm:min-w-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd
            data-testid={testId}
            className={cn(
              'font-heading text-3xl leading-tight font-semibold whitespace-nowrap tabular-nums',
              attention && value !== 0 && 'text-warning',
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
