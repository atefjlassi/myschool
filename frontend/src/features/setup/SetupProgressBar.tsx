'use client';

import { Progress, ProgressLabel, ProgressValue } from '@/components/ui/progress';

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
  const text = `${percent} %`;
  return (
    // Without `getAriaValueText` the text follows the locale of the server, then of the browser.
    <Progress value={percent} aria-label={label} getAriaValueText={() => text} className="gap-2">
      {showLabel && (
        <>
          <ProgressLabel>{label}</ProgressLabel>
          <ProgressValue dir="ltr" data-testid="setup-percent">
            {() => text}
          </ProgressValue>
        </>
      )}
    </Progress>
  );
}
