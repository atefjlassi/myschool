'use client';

import { PlusIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useState, useTransition } from 'react';
import {
  SHEET_CONTENT,
  SHEET_FOOTER,
  TALL_BODY,
  TALL_CONTENT,
  TALL_FOOTER,
  TALL_FORM,
  TALL_HEADER,
} from '@/components/bottom-sheet';
import { ChoiceLabel } from '@/components/ChoiceLabel';
import { FieldText } from '@/components/FieldText';
import { SearchInput } from '@/components/SearchInput';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ActionErrorMessage } from '@/features/platform/ActionErrorMessage';
import type { ActionFailure } from '@/features/setup/types';
import type { createSubject, renameSubject } from '../actions';
import { ARABIC_LETTER, foldName, subjectName } from '../names';
import type { Subject } from '../types';
import { SubjectName } from './bits';

const SHOWN = 6;

function useSubjectSave(onDone: (subject: Subject) => void) {
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  function run(save: () => Promise<{ ok: true; data: Subject } | ActionFailure>) {
    startTransition(async () => {
      const result = await save();
      if (result.ok) onDone(result.data);
      else setFailure(result);
    });
  }
  return { pending, failure, run };
}

function NameFields({
  names,
  onChange,
  failure,
}: {
  names: { nameFr: string; nameAr: string };
  onChange: (names: { nameFr: string; nameAr: string }) => void;
  failure: ActionFailure | null;
}) {
  const t = useTranslations('subjects');
  return (
    <>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <FieldText
          id="subject-nameFr"
          label={t('names.fr')}
          value={names.nameFr}
          onValueChange={(nameFr) => onChange({ ...names, nameFr })}
          error={failure?.fieldErrors?.nameFr}
          maxLength={80}
          dir="ltr"
          lang="fr"
        />
        <FieldText
          id="subject-nameAr"
          label={t('names.ar')}
          value={names.nameAr}
          onValueChange={(nameAr) => onChange({ ...names, nameAr })}
          error={failure?.fieldErrors?.nameAr}
          maxLength={80}
          dir="rtl"
          lang="ar"
        />
      </div>
      <p className="text-muted-foreground">{t('names.both')}</p>
      {/* A duplicate is said under the name; the toast is for the rest. */}
      <ActionErrorMessage
        code={failure?.fieldErrors ? undefined : failure?.code}
        trigger={failure}
        testId="subject-error"
      />
    </>
  );
}

/** AC-4, AC-5: a subject the school already has, or a new one. */
export function AddSubjectDialog({
  tenantId,
  establishmentId,
  levelLabel,
  available,
  create,
  onAdd,
  onClose,
}: {
  tenantId: string;
  establishmentId: string;
  levelLabel: string;
  /** Subjects of the school that are not in the level. */
  available: readonly Subject[];
  create: typeof createSubject;
  onAdd: (subject: Subject, counted: boolean, created: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations('subjects');
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const [names, setNames] = useState<{ nameFr: string; nameAr: string } | null>(null);
  const [counted, setCounted] = useState(true);
  const { pending, failure, run } = useSubjectSave((subject) => onAdd(subject, counted, true));
  const typed = query.trim();
  const folded = foldName(typed);
  const found = available.filter(
    (s) => foldName(s.nameFr).includes(folded) || foldName(s.nameAr).includes(folded),
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || !names) return;
    run(() => create(tenantId, establishmentId, names));
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={`${SHEET_CONTENT} ${TALL_CONTENT}`}
        data-testid="add-subject-dialog"
      >
        <DialogHeader className={TALL_HEADER}>
          <DialogTitle className="text-lg leading-snug font-semibold">{t('add.title')}</DialogTitle>
          <p className="text-muted-foreground">{levelLabel}</p>
        </DialogHeader>
        <form noValidate onSubmit={submit} className={TALL_FORM}>
          <div className={TALL_BODY}>
            {names ? (
              <>
                <NameFields names={names} onChange={setNames} failure={failure} />
                <ChoiceLabel look="plain">
                  <Checkbox name="counted" checked={counted} onCheckedChange={setCounted} />
                  {t('table.counted')}
                </ChoiceLabel>
                <p className="-mt-3 text-muted-foreground">{t('add.notCounted')}</p>
              </>
            ) : (
              <div className="flex flex-col gap-3">
                <SearchInput
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                  aria-label={t('add.search')}
                  placeholder={t('add.search')}
                  maxLength={80}
                  data-testid="add-subject-search"
                />
                <ul className="divide-y overflow-hidden rounded-lg border">
                  {found.slice(0, SHOWN).map((s) => (
                    <li key={s.id}>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-h-12 w-full justify-start rounded-none py-1.5 text-start whitespace-normal"
                        aria-label={t('add.choose', { name: subjectName(s, locale) })}
                        onClick={() => onAdd(s, true, false)}
                        data-testid="add-subject-choice"
                      >
                        <SubjectName names={s} />
                      </Button>
                    </li>
                  ))}
                  {found.length === 0 && (
                    <li className="px-3 py-2.5 text-muted-foreground">
                      {typed ? t('add.none') : t('add.allThere')}
                    </li>
                  )}
                  <li>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-auto min-h-11 w-full justify-start rounded-none py-1.5 text-start whitespace-normal text-link"
                      onClick={() =>
                        setNames(
                          ARABIC_LETTER.test(typed)
                            ? { nameFr: '', nameAr: typed }
                            : { nameFr: typed, nameAr: '' },
                        )
                      }
                      data-testid="add-subject-new"
                    >
                      <PlusIcon data-icon="inline-start" aria-hidden />
                      {typed ? t('add.create', { name: typed }) : t('add.createEmpty')}
                    </Button>
                  </li>
                </ul>
                {found.length > SHOWN && (
                  <p className="text-muted-foreground">
                    {t('add.more', { n: found.length - SHOWN })}
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter className={`${SHEET_FOOTER} ${TALL_FOOTER}`}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            {names && (
              <Button type="submit" disabled={pending} data-testid="add-subject-submit">
                {pending ? t('saving') : t('add.submit')}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** AC-6: the names change at once, in every level of the school. */
export function RenameSubjectDialog({
  tenantId,
  establishmentId,
  subject,
  rename,
  onDone,
  onClose,
}: {
  tenantId: string;
  establishmentId: string;
  subject: Subject;
  rename: typeof renameSubject;
  onDone: (subject: Subject) => void;
  onClose: () => void;
}) {
  const t = useTranslations('subjects');
  const [names, setNames] = useState({ nameFr: subject.nameFr, nameAr: subject.nameAr });
  const { pending, failure, run } = useSubjectSave(onDone);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t('close')}
        className={`${SHEET_CONTENT} sm:max-w-lg`}
        data-testid="rename-subject-dialog"
      >
        <DialogHeader>
          <DialogTitle className="text-lg leading-snug font-semibold">
            {t('rename.title')}
          </DialogTitle>
          <p className="text-muted-foreground">{t('rename.everywhere')}</p>
        </DialogHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending)
              run(() =>
                rename(tenantId, establishmentId, {
                  id: subject.id,
                  version: subject.version,
                  ...names,
                }),
              );
          }}
        >
          <NameFields names={names} onChange={setNames} failure={failure} />
          <DialogFooter className={SHEET_FOOTER}>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="rename-subject-submit">
              {pending ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
