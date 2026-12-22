import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { buttonVariants } from '@/components/ui/button';
import { createClasses } from '@/features/setup/actions';
import { ClassPlanner } from '@/features/setup/ClassPlanner';
import { establishmentContext, listOfferedLevels, listSchoolClasses } from '@/features/setup/data';
import { StepCard, WizardStepHeader } from '@/features/setup/StepHeader';
import { previousHref, settingsHref, stepHref } from '@/features/setup/steps';
import { Link } from '@/i18n/navigation';

/** Step 5: the classes of every open level, from one table (AC-7a). */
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
  return (
    <>
      <WizardStepHeader
        progress={ctx.progress}
        step={{ step: 'CLASSES', establishmentId }}
        title={t('titles.CLASSES')}
        description={t('classes.description')}
      />
      <StepCard>
        {levels.some((l) => l.active) ? (
          <>
            {classes.length > 0 && (
              <p className="text-sm text-gray-600 dark:text-gray-400">
                {t('classes.existing', { count: classes.length })}{' '}
                <Link
                  href={settingsHref(establishmentId, 'CLASSES')}
                  className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                >
                  {t('classes.editExisting')}
                </Link>
              </p>
            )}
            <ClassPlanner
              tenantId={ctx.access.tenantId}
              establishmentId={establishmentId}
              academicYearId={year.id}
              levels={levels}
              existing={classes}
              previousHref={previousHref(ctx.progress, { step: 'CLASSES', establishmentId })}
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
      </StepCard>
    </>
  );
}
