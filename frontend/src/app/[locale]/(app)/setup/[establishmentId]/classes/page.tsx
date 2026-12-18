import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { createClasses, deleteClass, updateClass } from '@/features/setup/actions';
import { nameOf } from '@/features/setup/catalog-label';
import { ClassGenerator } from '@/features/setup/ClassGenerator';
import { ClassTable } from '@/features/setup/ClassTable';
import { establishmentContext, listOfferedLevels, listSchoolClasses } from '@/features/setup/data';
import { StepHeader } from '@/features/setup/StepHeader';
import { previousHref, stepHref } from '@/features/setup/steps';
import { Link } from '@/i18n/navigation';

/** Step 5: classes of the current year, generated in bulk (AC-7). */
export default async function ClassesStepPage({
  params,
}: PageProps<'/[locale]/setup/[establishmentId]/classes'>) {
  const { establishmentId } = await params;
  const ctx = await establishmentContext(establishmentId);
  const locale = await getLocale();
  if (!ctx.year) redirect(`/${locale}${stepHref({ step: 'ACADEMIC_YEAR', establishmentId })}`);
  const year = ctx.year;
  const [t, levels, classes] = await Promise.all([
    getTranslations('setup'),
    listOfferedLevels(establishmentId, year.id),
    listSchoolClasses(establishmentId, year.id),
  ]);
  const previous = previousHref(ctx.progress, { step: 'CLASSES', establishmentId });
  return (
    <>
      <StepHeader
        context={`${nameOf(ctx.establishment, locale)} · ${year.label}`}
        title={t('steps.CLASSES')}
        description={t('classes.description')}
      />
      {levels.some((l) => l.active) ? (
        <>
          <ClassTable
            tenantId={ctx.access.tenantId}
            establishmentId={establishmentId}
            academicYearId={year.id}
            levels={levels}
            classes={classes}
            actions={{ update: updateClass, remove: deleteClass }}
          />
          <ClassGenerator
            tenantId={ctx.access.tenantId}
            mode="wizard"
            establishmentId={establishmentId}
            academicYearId={year.id}
            levels={levels}
            existing={classes}
            previousHref={previous}
            action={createClasses}
          />
        </>
      ) : (
        <div className="flex flex-col items-start gap-3" data-testid="classes-no-levels">
          <p className="text-sm text-gray-600 dark:text-gray-400">{t('classes.noLevels')}</p>
          <Link
            href={stepHref({ step: 'LEVELS', establishmentId })}
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('steps.LEVELS')}
          </Link>
        </div>
      )}
    </>
  );
}
