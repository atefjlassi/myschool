/** Progress of the setup, as a bar with its percentage. */
export function SetupProgressBar({
  label,
  percent,
  showLabel = false,
}: {
  label: string;
  percent: number;
  showLabel?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {showLabel && (
        <div className="flex justify-between text-sm font-medium text-gray-800 dark:text-white/90">
          <span>{label}</span>
          <span
            dir="ltr"
            className="text-gray-600 tabular-nums dark:text-gray-400"
            data-testid="setup-percent"
          >
            {percent} %
          </span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
      >
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
