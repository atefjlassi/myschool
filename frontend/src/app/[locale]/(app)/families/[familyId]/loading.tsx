import { RecordLoading } from '@/features/students/components/RecordLoading';

/** Family record skeleton (header + two cards), instead of the list's rows. */
export default function Loading() {
  return <RecordLoading testId="family-loading" />;
}
