import { setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { MyClassesView } from '@/features/teaching/components/MyClassesView';
import { loadMyClasses, requireTeacher } from '@/features/teaching/data';

/** "Mes classes" for a person who also has an office role; the home page of the others (F-111 AC-11). */
export default async function MyClassesPage({ params }: PageProps<'/[locale]/my-classes'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { session, home } = await requireTeacher();
  if (home === '/') redirect({ href: '/', locale });
  return <MyClassesView data={await loadMyClasses(session)} />;
}
