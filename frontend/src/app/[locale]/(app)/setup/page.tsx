import { redirect } from 'next/navigation';
import { getSetupProgress } from '@/features/setup/data';
import { stepHref } from '@/features/setup/steps';

/** AC-1 resume (design §8.2): open the first step not completed (`done` once finished). */
export default async function SetupPage({ params }: PageProps<'/[locale]/setup'>) {
  const { locale } = await params;
  const progress = await getSetupProgress();
  redirect(`/${locale}${stepHref(progress.nextStep)}`);
}
