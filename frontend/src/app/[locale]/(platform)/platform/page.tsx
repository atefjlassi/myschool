import { redirect } from 'next/navigation';
import { CONSOLE_ORGANIZATIONS } from '@/features/platform/paths';

export default function PlatformHome() {
  redirect(CONSOLE_ORGANIZATIONS);
}
