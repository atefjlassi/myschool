'use client';

import {
  ArchiveIcon,
  ArrowLeftIcon,
  ArrowRightLeftIcon,
  BuildingIcon,
  ChevronDownIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { InUseDialog } from '@/components/InUseDialog';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import { PageTitle } from '@/components/PageTitle';
import { Link, useRouter } from '@/i18n/navigation';
import { formatPlainDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import type {
  archiveStudent,
  changeStudentEstablishment,
  deleteStudent,
  moveStudent,
  restoreStudent,
  updateStudent,
} from '../actions';
import { displayName, establishmentName, familyLastName, otherName, scriptAttrs } from '../names';
import type { StudentDetail } from '../types';
import { useStudentAction } from '../use-student-action';
import {
  Card,
  DoneStatus,
  IncompleteBadge,
  MatriculeText,
  OtherEstablishmentBadge,
  PersonName,
  PhoneText,
  PrimaryBadge,
  ReadOnlyBadge,
  StatusBadge,
} from './bits';
import { ConfirmDialog } from './ConfirmDialog';
import { IncompleteCallout } from './IncompleteCallout';
import {
  ArchiveDialog,
  ChangeEstablishmentDialog,
  EditStudentDialog,
  MoveFamilyDialog,
} from './StudentDialogs';

type DialogKind = 'edit' | 'archive' | 'restore' | 'move' | 'establishment' | 'delete' | 'inUse';

export type StudentDetailActions = {
  update: typeof updateStudent;
  archive: typeof archiveStudent;
  restore: typeof restoreStudent;
  move: typeof moveStudent;
  changeEstablishment: typeof changeStudentEstablishment;
  remove: typeof deleteStudent;
};

/**
 * Fiche élève (design §3.4/§3.5, AC-21…AC-24, AC-28): identity, family block, life-cycle
 * actions. Every button comes from `allowedActions` (absent, not disabled, when not allowed);
 * the read-only badge shows when the caller cannot edit. The Historique tab content is rendered
 * on the server and passed in.
 */
export function StudentDetailView({
  tenantId,
  student,
  showEstablishment,
  otherEstablishments,
  done,
  focusKey,
  tab,
  history,
  actions,
}: {
  tenantId: string;
  student: StudentDetail;
  showEstablishment: boolean;
  /** Targets of "Changer d'établissement" (labelled). */
  otherEstablishments: Array<{ id: string; label: string }>;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
  tab: 'file' | 'history';
  history?: ReactNode;
  actions: StudentDetailActions;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const router = useRouter();
  const action = useStudentAction();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const can = (a: StudentDetail['allowedActions'][number]) => student.allowedActions.includes(a);
  const readOnly = !can('EDIT');
  const title = displayName(student, locale, 'natural');
  const subtitle = otherName(student, locale, 'natural');
  const plainName = title.text;
  const family = student.family;
  const primary = family.guardians.find((g) => g.primary) ?? family.guardians[0];
  const familyName = t('familyName', { name: familyLastName(primary, locale) });
  const ref = { tenantId, studentId: student.id, version: student.version };

  function open(kind: DialogKind) {
    action.setFailure(null);
    setDialog(kind);
  }
  const close = () => setDialog(null);
  const done_ = { onSuccess: close };

  const moreItems = [
    can('ARCHIVE') && (
      <DropdownMenuItem key="archive" onClick={() => open('archive')} data-testid="action-archive">
        <ArchiveIcon />
        {t('action.archive')}
      </DropdownMenuItem>
    ),
    can('RESTORE') && (
      <DropdownMenuItem key="restore" onClick={() => open('restore')} data-testid="action-restore">
        <RotateCcwIcon />
        {t('action.restore')}
      </DropdownMenuItem>
    ),
    can('MOVE_FAMILY') && (
      <DropdownMenuItem key="move" onClick={() => open('move')} data-testid="action-move">
        <ArrowRightLeftIcon />
        {t('action.moveFamily')}
      </DropdownMenuItem>
    ),
    can('CHANGE_ESTABLISHMENT') && otherEstablishments.length > 0 && (
      <DropdownMenuItem
        key="establishment"
        onClick={() => open('establishment')}
        data-testid="action-establishment"
      >
        <BuildingIcon />
        {t('action.changeEstablishment')}
      </DropdownMenuItem>
    ),
  ].filter(Boolean);

  const detailHref = `/students/${student.id}`;
  const gaps = student.documentGaps;

  return (
    <div className="flex flex-col gap-5" data-testid="student-detail">
      <Link
        href="/students"
        className="inline-flex items-center gap-1 self-start text-sm text-gray-600 hover:text-brand-600 dark:text-gray-400"
      >
        <ArrowLeftIcon className="size-4 rtl:rotate-180" />
        {t('detail.back')}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <PageTitle focusKey={focusKey} testId="student-title">
            <span {...scriptAttrs(title.script)}>{title.text}</span>
          </PageTitle>
          {subtitle && (
            <span {...scriptAttrs(subtitle.script)} className="text-start text-gray-500">
              {subtitle.text}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={student.status} />
            <Badge color="gray" size="sm" data-testid="badge-matricule">
              {t('badge.matricule', { mat: '' })}
              <MatriculeText value={student.matricule} />
            </Badge>
            {showEstablishment && (
              <Badge color="info" size="sm">
                {establishmentName(student.establishment, locale)}
              </Badge>
            )}
            {gaps.length > 0 && <IncompleteBadge />}
            {readOnly && <ReadOnlyBadge />}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('EDIT') && (
            <Button variant="outline" onClick={() => open('edit')} data-testid="student-edit">
              <PencilIcon />
              {t('common.edit')}
            </Button>
          )}
          {(moreItems.length > 0 || can('DELETE')) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" data-testid="student-more">
                    {t('detail.more')}
                    <ChevronDownIcon />
                  </Button>
                }
              />
              <DropdownMenuContent align="end">
                {moreItems}
                {can('DELETE') && (
                  <>
                    {moreItems.length > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuItem
                      variant="destructive"
                      onClick={() => open('delete')}
                      data-testid="action-delete"
                    >
                      <Trash2Icon />
                      {t('action.delete')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <DoneStatus message={done} />
      {action.failure?.code && !dialog && (
        <ActionErrorMessage code={action.failure.code} testId="student-action-error" />
      )}

      {student.status === 'ARCHIVED' && (
        <div
          data-testid="archived-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700 dark:border-gray-800 dark:bg-white/3 dark:text-gray-300"
        >
          <div className="flex flex-col gap-1">
            <strong className="font-medium">
              {t('detail.archivedBanner', {
                date: student.archivedOn ? formatPlainDate(student.archivedOn, locale) : '—',
                reason: student.archiveReason ? t(`reason.${student.archiveReason}`) : '—',
              })}
            </strong>
            <span>{t('detail.archivedHelp')}</span>
          </div>
          {can('RESTORE') && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => open('restore')}
              data-testid="banner-restore"
            >
              <RotateCcwIcon />
              {t('action.restore')}
            </Button>
          )}
        </div>
      )}

      {tab === 'file' && gaps.length > 0 && (
        <IncompleteCallout
          groups={[{ who: 'student', gaps }]}
          action={
            can('EDIT') ? (
              <Button
                variant="outline"
                size="sm"
                className="self-start"
                onClick={() => open('edit')}
                data-testid="incomplete-complete"
              >
                {t('warn.complete')}
              </Button>
            ) : undefined
          }
        />
      )}

      {can('VIEW_HISTORY') && (
        <nav
          aria-label={t('detail.tabFile')}
          className="border-b border-gray-200 dark:border-gray-800"
        >
          <ul className="flex gap-1">
            {(['file', 'history'] as const).map((k) => (
              <li key={k}>
                <Link
                  href={k === 'file' ? detailHref : `${detailHref}?tab=history`}
                  prefetch={false}
                  aria-current={tab === k ? 'page' : undefined}
                  data-testid={`tab-${k}`}
                  className={cn(
                    '-mb-px block border-b-2 px-3 py-2 text-sm',
                    tab === k
                      ? 'border-brand-500 font-medium text-brand-600'
                      : 'border-transparent text-gray-600 hover:text-gray-800',
                  )}
                >
                  {k === 'file' ? t('detail.tabFile') : t('detail.tabHistory')}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {tab === 'history' ? (
        history
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title={t('detail.identity')} testId="identity-card">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {(
                [
                  ['lastNameFr', student.lastNameFr, 'fr'],
                  ['firstNameFr', student.firstNameFr, 'fr'],
                  ['lastNameAr', student.lastNameAr, 'ar'],
                  ['firstNameAr', student.firstNameAr, 'ar'],
                ] as const
              ).map(([field, value, script]) => (
                <Field key={field} label={t(`f.${field}`)}>
                  {value ? <span {...scriptAttrs(script)}>{value}</span> : <Missing />}
                </Field>
              ))}
              <Field label={t('f.birthDate')}>
                {student.birthDate ? formatPlainDate(student.birthDate, locale) : <Missing />}
              </Field>
              <Field label={t('f.gender')}>
                {student.gender ? t(`gender.${student.gender}`) : <Missing />}
              </Field>
              <Field label={t('f.matricule')}>
                <MatriculeText value={student.matricule} testId="identity-matricule" />
              </Field>
              <Field label={t('f.establishment')}>
                {establishmentName(student.establishment, locale)}
              </Field>
              <div className="sm:col-span-2">
                <Field label={t('f.notes')}>
                  {student.notes ? (
                    <span dir="auto" className="whitespace-pre-line">
                      {student.notes}
                    </span>
                  ) : (
                    t('common.none')
                  )}
                </Field>
              </div>
            </dl>
          </Card>

          <Card
            title={familyName}
            testId="family-card"
            actions={
              <Link
                href={`/families/${family.id}`}
                prefetch={false}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
                data-testid="open-family"
              >
                {t('detail.openFamily')}
              </Link>
            }
          >
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t('detail.guardians')}</h3>
              <ul className="flex flex-col gap-2" data-testid="family-guardians">
                {family.guardians.map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <PersonName names={g} withOther className="font-medium" />
                    <span className="text-gray-500">· {t(`rel.${g.relationship}`)}</span>
                    {g.phone && <PhoneText phone={g.phone} link />}
                    {g.primary && <PrimaryBadge />}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t('detail.siblings')}</h3>
              {family.siblings.length === 0 ? (
                <p className="text-sm text-gray-500">{t('detail.noSiblings')}</p>
              ) : (
                <ul className="flex flex-col gap-2" data-testid="siblings">
                  {family.siblings.map((c, i) => (
                    <li
                      key={c.id ?? `out-${i}`}
                      data-testid={c.inScope ? 'sibling-in-scope' : 'sibling-out-of-scope'}
                      className="flex flex-wrap items-center gap-2 text-sm"
                    >
                      {c.inScope && c.id ? (
                        <Link
                          href={`/students/${c.id}`}
                          prefetch={false}
                          className="text-brand-600 hover:underline"
                        >
                          <PersonName names={c} />
                        </Link>
                      ) : (
                        <PersonName names={c} />
                      )}
                      {c.inScope ? (
                        <>
                          <span className="text-gray-500">
                            · <MatriculeText value={c.matricule} />
                          </span>
                          {showEstablishment && (
                            <span className="text-gray-500">
                              · {establishmentName(c.establishment, locale)}
                            </span>
                          )}
                          {c.status === 'ARCHIVED' && <StatusBadge status="ARCHIVED" />}
                        </>
                      ) : (
                        <>
                          <span className="text-gray-500">
                            · {establishmentName(c.establishment, locale)}
                          </span>
                          <OtherEstablishmentBadge />
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {can('ADD_SIBLING') && (
              <Link
                href={`/students/new?familyId=${family.id}`}
                className={buttonVariants({ variant: 'outline', className: 'self-start' })}
                data-testid="add-sibling"
              >
                <PlusIcon />
                {t('action.addSibling')}
              </Link>
            )}
          </Card>
        </div>
      )}

      {dialog === 'edit' && (
        <EditStudentDialog
          key={student.version}
          open
          student={student}
          canEditMatricule={can('EDIT_MATRICULE')}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onReload={() => {
            action.setFailure(null);
            router.refresh();
          }}
          onSubmit={(values) =>
            action.run(
              () =>
                actions.update({
                  ...ref,
                  canEditMatricule: can('EDIT_MATRICULE'),
                  initial: {
                    lastNameFr: student.lastNameFr ?? '',
                    firstNameFr: student.firstNameFr ?? '',
                    lastNameAr: student.lastNameAr ?? '',
                    firstNameAr: student.firstNameAr ?? '',
                    birthDate: student.birthDate ?? '',
                    gender: student.gender ?? '',
                    notes: student.notes ?? '',
                    matricule: student.matricule,
                  },
                  values,
                }),
              done_,
            )
          }
        />
      )}
      {dialog === 'archive' && (
        <ArchiveDialog
          open
          name={plainName}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(v) => action.run(() => actions.archive({ ...ref, ...v }), done_)}
        />
      )}
      <ConfirmDialog
        open={dialog === 'restore'}
        title={t('restore.title', { name: plainName })}
        description={t('restore.body')}
        confirmLabel={t('action.restore')}
        pending={action.pending}
        errorCode={action.failure?.code}
        onCancel={close}
        onConfirm={() => action.run(() => actions.restore(ref), done_)}
        testId="restore-dialog"
      />
      {dialog === 'move' && (
        <MoveFamilyDialog
          open
          name={plainName}
          currentFamilyId={family.id}
          currentFamilyName={familyName}
          lastOfFamily={family.siblings.length === 0}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(targetFamilyId) =>
            action.run(() => actions.move({ ...ref, targetFamilyId }), done_)
          }
        />
      )}
      {dialog === 'establishment' && (
        <ChangeEstablishmentDialog
          open
          name={plainName}
          options={otherEstablishments}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(establishmentId) =>
            action.run(() => actions.changeEstablishment({ ...ref, establishmentId }), done_)
          }
        />
      )}
      <ConfirmDialog
        open={dialog === 'delete'}
        title={t('delete.title', { name: plainName })}
        description={t('delete.body', { mat: student.matricule })}
        confirmLabel={t('delete.confirm')}
        destructive
        pending={action.pending}
        errorCode={action.failure?.code === 'student.inUse' ? null : action.failure?.code}
        onCancel={close}
        onConfirm={() =>
          action.run(() => actions.remove(ref), {
            onSuccess: close,
            onFailure: (f) => {
              if (f.code === 'student.inUse') setDialog('inUse');
            },
          })
        }
        testId="delete-dialog"
      >
        {family.siblings.length === 0 && (
          <p
            className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
            data-testid="delete-family-note"
          >
            {t('delete.bodyFamily')}
          </p>
        )}
      </ConfirmDialog>
      <InUseDialog
        sheet
        open={dialog === 'inUse'}
        title={t('inUse.title')}
        description={t('inUse.student')}
        actionLabel={t('inUse.archive')}
        pending={false}
        onCancel={close}
        onDeactivate={() => (can('ARCHIVE') ? open('archive') : close())}
      />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="text-gray-800 dark:text-white/90">{children}</dd>
    </div>
  );
}

function Missing() {
  const t = useTranslations('students');
  return (
    <span
      className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400"
      data-testid="not-provided"
    >
      <TriangleAlertIcon className="size-3.5" aria-hidden />
      {t('common.notProvided')}
    </span>
  );
}
