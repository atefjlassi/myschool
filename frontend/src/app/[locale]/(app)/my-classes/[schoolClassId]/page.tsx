import { notFound, unstable_rethrow } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { MyClassView } from '@/features/teaching/components/MyClassView';
import { getMyClass, loadMyClasses, requireTeacher } from '@/features/teaching/data';
import type { MyClass } from '@/features/teaching/types';

/** One class of a teacher with its pupils (F-111 AC-13). Any other class gives the 404 page (AC-14). */
export default async function MyClassPage({
  params,
}: PageProps<'/[locale]/my-classes/[schoolClassId]'>) {
  const { locale, schoolClassId } = await params;
  setRequestLocale(locale);
  const { session, home } = await requireTeacher();
  let schoolClass: MyClass | null = null;
  try {
    schoolClass = await getMyClass(session, schoolClassId);
  } catch (e) {
    unstable_rethrow(e);
    console.error('Failed to load my class', e instanceof Error ? e.name : 'error');
    // The list of pupils is missing: say which class it is, when that is known.
    const mine = await loadMyClasses(session);
    const known = mine?.schools
      .flatMap((s) => s.classes)
      .find((c) => c.schoolClassId === schoolClassId);
    return <MyClassView schoolClass={known ?? null} pupils={null} backHref={home} />;
  }
  if (!schoolClass) notFound();
  return <MyClassView schoolClass={schoolClass} pupils={schoolClass.pupils} backHref={home} />;
}
