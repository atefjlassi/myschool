'use client';

import { ErrorBoundaryContent } from '@/components/error-boundary-content';

export default function WizardError(props: { error: unknown; retry: () => void }) {
  return <ErrorBoundaryContent {...props} />;
}
