import { ArrowLeftIcon } from 'lucide-react';
import { redirect, unstable_rethrow } from 'next/navigation';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { PageTitle } from '@/components/PageTitle';
import { buttonVariants } from '@/components/ui/button';
import { undoImport } from '@/features/student-import/actions';
import { listImports } from '@/features/student-import/data';
import { ImportHistory, ImportReport } from '@/features/student-import/ImportReport';
import { ImportSteps } from '@/features/student-import/ImportSteps';
import { ImportWizard } from '@/features/student-import/ImportWizard';
import type { StudentImport } from '@/features/student-import/types';
import { requireStudentsAccess } from '@/features/students/data';
import { establishmentName } from '@/features/students/names';
import { Link } from '@/i18n/navigation';

/**
 * Importer des élèves depuis Excel (F-109): writers of students. `?report=<id>` shows the result of
 * an import of `?establishment=`, then the earlier ones.
 */
export default async function StudentImportPage({
  params,
  searchParams,
}: PageProps<'/[locale]/students/import'>) {
  const { locale } = await params;
  setRequestLocale(locale);
  const access = await requireStudentsAccess();
  if (!access.canWrite) redirect(`/${locale}/forbidden`);
  const t = await getTranslations('import');
  const uiLocale = await getLocale();
  const sp = await searchParams;
  const establishments = access.writableEstablishments;
  const asked = establishments.find((e) => e.id === sp.establishment);
  const lists = await Promise.all(
    (asked ? [asked] : establishments).map(async (e) => {
      let items: StudentImport[] = [];
      try {
        items = (await listImports(access.session, e.id)).content;
      } catch (error) {
        unstable_rethrow(error);
        console.error('Failed to load the imports', error instanceof Error ? error.message : error);
      }
      return { establishment: e, items };
    }),
  );
  const report = asked ? lists[0].items.find((i) => i.id === sp.report) : undefined;
  const history = lists
    .filter((l) => l.items.length > 0)
    .map(({ establishment, items }) => (
      <div key={establishment.id} className="flex flex-col gap-2">
        {establishments.length > 1 && (
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
            {establishmentName(establishment, uiLocale)}
          </p>
        )}
        <ImportHistory
          tenantId={access.tenantId}
          establishmentId={establishment.id}
          items={items}
          undo={undoImport}
        />
      </div>
    ));

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/students"
        className="inline-flex items-center gap-1 self-start text-sm text-gray-600 hover:text-brand-600 dark:text-gray-400"
      >
        <ArrowLeftIcon className="size-4 rtl:rotate-180" />
        {t('back')}
      </Link>
      {report && asked ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 page-banner">
            <PageTitle focusKey={report.id} testId="import-title">
              {report.undoneAt ? t('report.undone') : t('report.title', { n: report.studentCount })}
            </PageTitle>
            <Link href="/students/import" className={buttonVariants({ variant: 'outline' })}>
              {t('report.another')}
            </Link>
          </div>
          <ImportSteps current="report" />
          <ImportReport item={report} establishmentId={asked.id} />
          {history}
        </>
      ) : (
        <ImportWizard
          tenantId={access.tenantId}
          establishments={establishments.map((e) => ({
            id: e.id,
            label: establishmentName(e, uiLocale),
          }))}
          history={history}
        />
      )}
    </div>
  );
}
