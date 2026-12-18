import { redirect } from 'next/navigation';
import { requireSetupAccess } from '@/features/setup/data';

/** First Settings tab of the role. */
export default async function SettingsPage({ params }: PageProps<'/[locale]/settings'>) {
  const { locale } = await params;
  const { isOwner } = await requireSetupAccess();
  redirect(`/${locale}/settings/${isOwner ? 'organization' : 'establishments'}`);
}
