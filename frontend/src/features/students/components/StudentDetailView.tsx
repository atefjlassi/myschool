'use client';

import {
  ArchiveIcon,
  ArrowRightLeftIcon,
  BuildingIcon,
  ChevronDownIcon,
  PencilIcon,
  RotateCcwIcon,
  Trash2Icon,
} from 'lucide-react';
import { LevelDisc } from '@/features/enrollment/components/LevelDisc';
import { useLocale, useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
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
import { useRouter } from '@/i18n/navigation';
import { formatPlainDate } from '@/lib/dates';
import type {
  archiveStudent,
  changeStudentEstablishment,
  deleteStudent,
  moveStudent,
  restoreStudent,
  updateStudent,
} from '../actions';
import { displayName, familyLastName, initials, otherName, scriptAttrs } from '../names';
import type { RunningFees, StudentDetail } from '../types';
import { useStudentAction } from '../use-student-action';
import { DoneStatus, ReadOnlyBadge, RecordTabs, StatusBadge } from './bits';
import { ConfirmDialog } from './ConfirmDialog';
import { MissingInfo, StudentFacts, StudentFamilyCard, StudentIdentityCard } from './StudentFile';
import {
  ArchiveDialog,
  ChangeEstablishmentDialog,
  EditStudentDialog,
  MoveFamilyDialog,
} from './StudentDialogs';
import { PageHeader } from '@/components/PageHeader';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { Card, CardContent } from '@/components/ui/card';
import { Notice } from '@/components/Notice';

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
 * Fiche élève (docs/design/ui-redesign, AC-21…AC-24, AC-28): name and key facts, family, identity,
 * life-cycle actions. Every button comes from `allowedActions` (absent, not disabled, when not allowed);
 * the read-only badge shows when the caller cannot edit. The Historique tab content is rendered
 * on the server and passed in.
 */
export function StudentDetailView({
  tenantId,
  student,
  today,
  showEstablishment,
  otherEstablishments,
  done,
  focusKey,
  tab,
  history,
  fees,
  runningFees = null,
  enrollments,
  actions,
}: {
  tenantId: string;
  student: StudentDetail;
  /** Today in Tunis (`YYYY-MM-DD`), from the server, for the age. */
  today: string;
  showEstablishment: boolean;
  /** Targets of "Changer d'établissement" (labelled). */
  otherEstablishments: Array<{ id: string; label: string }>;
  done?: string | null;
  /** Set after an action whose result is announced: the `<h1>` takes focus (design §6). */
  focusKey?: string | null;
  tab: 'file' | 'fees' | 'history';
  history?: ReactNode;
  /** Tab "Frais" (F-104), rendered by the page. */
  fees?: ReactNode;
  /** The running school year and what an archive removes (F-104 AC-35, AC-37); `null`: no fees. */
  runningFees?: RunningFees | null;
  /** "Scolarité" (F-103), rendered by the page. */
  enrollments?: ReactNode;
  actions: StudentDetailActions;
}) {
  const t = useTranslations('students');
  const locale = useLocale();
  const router = useRouter();
  const action = useStudentAction();
  const [dialog, setDialog] = useState<DialogKind | null>(null);
  const can = (a: StudentDetail['allowedActions'][number]) => student.allowedActions.includes(a);
  const readOnly = !can('EDIT');
  const archived = student.status === 'ARCHIVED';
  const title = displayName(student, locale, 'natural');
  const subtitle = otherName(student, locale, 'natural');
  const plainName = title.text;
  const family = student.family;
  const primary = family.guardians.find((g) => g.primary) ?? family.guardians[0];
  const familyName = t('familyName', { name: familyLastName(primary, locale) });
  const ref = { tenantId, studentId: student.id, version: student.version };
  const running = runningFees && { ...runningFees, studentId: student.id };

  function open(kind: DialogKind) {
    action.setFailure(null);
    setDialog(kind);
  }
  const close = () => setDialog(null);
  const done_ = { onSuccess: close };

  // An archived student: restoring is the main action, editing moves to the menu.
  const moreItems = [
    can('EDIT') && archived && (
      <DropdownMenuItem key="edit" onClick={() => open('edit')} data-testid="action-edit">
        <PencilIcon />
        {t('common.edit')}
      </DropdownMenuItem>
    ),
    can('ARCHIVE') && (
      <DropdownMenuItem key="archive" onClick={() => open('archive')} data-testid="action-archive">
        <ArchiveIcon />
        {t('action.archive')}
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
    <div className="flex flex-col gap-6" data-testid="student-detail">
      <PageBreadcrumb
        parents={[{ href: '/students', label: t('detail.back') }]}
        current={<bdi {...scriptAttrs(title.script)}>{title.text}</bdi>}
      />

      <PageHeader>
        <div className="flex min-w-0 items-center gap-4">
          <LevelDisc large level={student.currentEnrollment?.level.shortCode}>
            {initials(student, locale)}
          </LevelDisc>
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <PageTitle focusKey={focusKey} testId="student-title">
                <bdi {...scriptAttrs(title.script)}>{title.text}</bdi>
              </PageTitle>
              <StatusBadge status={student.status} />
              {readOnly && <ReadOnlyBadge />}
            </div>
            {subtitle && (
              // Isolated inline run in a start-aligned line: an Arabic name on an FR page sits
              // under the French one instead of floating as a full-width RTL block (and vice versa).
              <p className="text-start text-muted-foreground" data-testid="student-subtitle">
                <bdi {...scriptAttrs(subtitle.script)}>{subtitle.text}</bdi>
              </p>
            )}
          </div>
        </div>
        <div className="flex w-full gap-2 *:flex-1 sm:w-auto sm:*:flex-none">
          {can('RESTORE') && (
            <Button onClick={() => open('restore')} data-testid="student-restore">
              <RotateCcwIcon data-icon="inline-start" />
              {t('action.restore')}
            </Button>
          )}
          {can('EDIT') && !archived && (
            <Button
              // The main action of the "Frais" tab is the payment.
              variant={tab === 'fees' ? 'outline' : 'default'}
              onClick={() => open('edit')}
              data-testid="student-edit"
            >
              <PencilIcon data-icon="inline-start" />
              {t('common.edit')}
            </Button>
          )}
          {(moreItems.length > 0 || can('DELETE')) && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button variant="outline" data-testid="student-more">
                    {t('detail.more')}
                    <ChevronDownIcon data-icon="inline-end" />
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-64">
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
      </PageHeader>
      <Card>
        <CardContent>
          <StudentFacts student={student} today={today} />
        </CardContent>
      </Card>

      <DoneStatus message={done} />
      {action.failure?.code && !dialog && (
        <ActionErrorMessage
          code={action.failure.code}
          trigger={action.failure}
          testId="student-action-error"
        />
      )}

      {archived && (
        <Notice
          testId="archived-banner"
          icon={ArchiveIcon}
          title={t('detail.archivedBanner', {
            date: student.archivedOn ? formatPlainDate(student.archivedOn, locale) : '—',
            reason: student.archiveReason ? t(`reason.${student.archiveReason}`) : '—',
          })}
        >
          {t('detail.archivedHelp')}
        </Notice>
      )}

      {tab === 'file' && gaps.length > 0 && (
        <MissingInfo
          gaps={gaps}
          action={
            can('EDIT') && (
              <Button
                variant="outline"
                onClick={() => open('edit')}
                data-testid="incomplete-complete"
              >
                <PencilIcon data-icon="inline-start" />
                {t('warn.complete')}
              </Button>
            )
          }
        />
      )}

      <RecordTabs
        label={t('detail.tabs')}
        current={tab}
        fileHref={detailHref}
        fileLabel={t('detail.tabFile')}
        feesLabel={t('detail.tabFees')}
        historyLabel={can('VIEW_HISTORY') ? t('detail.tabHistory') : undefined}
      />

      {tab === 'history' ? (
        history
      ) : tab === 'fees' ? (
        fees
      ) : (
        <>
          {enrollments}
          <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
            <StudentFamilyCard
              student={student}
              familyName={familyName}
              showEstablishment={showEstablishment}
              canAddSibling={can('ADD_SIBLING')}
            />
            <StudentIdentityCard student={student} />
          </div>
        </>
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
          runningFees={running}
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
      >
        <p className="text-sm text-muted-foreground" data-testid="restore-subscriptions">
          {t('restore.subscriptions')}
        </p>
      </ConfirmDialog>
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
          runningFees={running}
          pending={action.pending}
          failure={action.failure}
          onClose={close}
          onSubmit={(values) =>
            action.run(() => actions.changeEstablishment({ ...ref, ...values }), done_)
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
            className="rounded-xl border border-warning-border bg-warning-ground p-3 text-sm text-warning"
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
