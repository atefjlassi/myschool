'use client';

import { PencilIcon, PlusIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { FieldErrorText, FieldText } from '@/components/FieldText';
import { FormFeedback } from '@/components/FormFeedback';
import { InUseDialog } from '@/components/InUseDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { deleteService, saveServices, updateService } from './actions';
import { ActiveBadge } from './ActiveBadge';
import { SERVICE_TYPES, type SchoolService, type SchoolServiceType } from './types';
import { useSetupAction } from './use-setup-action';

type Actions = {
  save: typeof saveServices;
  update: typeof updateService;
  remove: typeof deleteService;
};

/**
 * Settings "Services" (AC-8, AC-9): the services with their names in both languages, type and
 * status; one dialog adds or edits a service. A service in use is deactivated, not deleted.
 */
export function ServicesTable({
  tenantId,
  establishmentId,
  services,
  actions,
}: {
  tenantId: string;
  establishmentId: string;
  services: SchoolService[];
  actions: Actions;
}) {
  const t = useTranslations('setup');
  const [target, setTarget] = useState<string | 'new' | null>(null);
  const [saved, setSaved] = useState(false);
  const editing = services.find((s) => s.id === target) ?? null;
  return (
    <div className="flex flex-col gap-4" data-testid="service-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-gray-800 dark:text-white/90">
          {t('services.offeredTitle')}
        </h2>
        <Button
          className="h-11 w-full sm:w-auto"
          onClick={() => setTarget('new')}
          data-testid="service-add"
        >
          <PlusIcon />
          {t('services.addOne')}
        </Button>
      </div>
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('services.pricesLater')}</p>
      <FormFeedback failure={null} saved={saved} testId="service-list" />
      {services.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400" data-testid="services-empty">
          {t('services.empty')}
        </p>
      ) : (
        <Table>
          <TableHeader className="bg-gray-50 dark:bg-white/3">
            <TableRow>
              <TableHead>{t('services.service')}</TableHead>
              <TableHead className="hidden sm:table-cell">{t('services.inArabic')}</TableHead>
              <TableHead className="hidden md:table-cell">{t('services.type')}</TableHead>
              <TableHead>{t('common.status')}</TableHead>
              <TableHead>
                <span className="sr-only">{t('common.actions')}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.map((s) => (
              <TableRow key={s.id} data-testid="service-item" data-type={s.type}>
                <TableCell className="font-medium text-gray-800 dark:text-white/90">
                  <bdi lang="fr">{s.nameFr}</bdi>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {s.nameAr ? (
                    <bdi lang="ar">{s.nameAr}</bdi>
                  ) : (
                    <Badge color="warning" size="sm">
                      {t('services.missingAr')}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {t(`services.types.${s.type}` as 'services.types.CANTEEN')}
                </TableCell>
                <TableCell>
                  <ActiveBadge active={s.active} />
                </TableCell>
                <TableCell className="text-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setTarget(s.id)}
                    aria-label={`${t('common.edit')} ${s.nameFr}`}
                    data-testid="service-edit"
                  >
                    <PencilIcon />
                    {t('common.edit')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {(target === 'new' || editing) && (
        <ServiceDialog
          key={target}
          tenantId={tenantId}
          establishmentId={establishmentId}
          service={editing}
          actions={actions}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            setSaved(true);
          }}
        />
      )}
    </div>
  );
}

function ServiceDialog({
  tenantId,
  establishmentId,
  service,
  actions,
  onClose,
  onDone,
}: {
  tenantId: string;
  establishmentId: string;
  /** `null`: a new service. */
  service: SchoolService | null;
  actions: Actions;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('setup');
  const suggestion = (type: SchoolServiceType, field: 'nameFr' | 'nameAr') =>
    type === 'OTHER'
      ? ''
      : t(`services.suggestions.${type}.${field}` as 'services.suggestions.CANTEEN.nameFr');
  const [type, setType] = useState<SchoolServiceType>(service?.type ?? 'CANTEEN');
  const [nameFr, setNameFr] = useState(service?.nameFr ?? suggestion('CANTEEN', 'nameFr'));
  const [nameAr, setNameAr] = useState(
    service ? (service.nameAr ?? '') : suggestion('CANTEEN', 'nameAr'),
  );
  const [inUse, setInUse] = useState(false);
  const { pending, failure, run } = useSetupAction();
  const err = (field: string) =>
    failure?.fieldErrors?.[field] ?? failure?.fieldErrors?.[`services[0].${field}`];

  function changeType(next: SchoolServiceType) {
    // The proposed names follow the type until they are edited.
    if (nameFr === suggestion(type, 'nameFr')) setNameFr(suggestion(next, 'nameFr'));
    if (nameAr === suggestion(type, 'nameAr')) setNameAr(suggestion(next, 'nameAr'));
    setType(next);
  }

  function update(patch: Record<string, unknown>) {
    if (!service) return;
    setInUse(false);
    run(
      () =>
        actions.update({
          tenantId,
          establishmentId,
          schoolServiceId: service.id,
          patch: { version: service.version, ...patch },
        }),
      { onSuccess: onDone },
    );
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (service) {
      update({ nameFr, nameAr });
      return;
    }
    run(
      () =>
        actions.save({
          tenantId,
          mode: 'settings',
          establishmentId,
          rows: [{ type, nameFr, nameAr }],
        }),
      { onSuccess: onDone },
    );
  }

  function remove() {
    if (!service) return;
    run(
      () =>
        actions.remove({
          tenantId,
          establishmentId,
          schoolServiceId: service.id,
          version: service.version,
        }),
      { onSuccess: onDone, onFailure: (f) => setInUse(f.code === 'service.inUse') },
    );
  }

  if (inUse && service) {
    return (
      <InUseDialog
        open
        names={[service.nameFr]}
        pending={pending}
        onDeactivate={() => update({ active: false })}
        onCancel={onClose}
      />
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t('common.cancel')} data-testid="service-dialog">
        <DialogHeader>
          <DialogTitle>
            {service ? t('services.editTitle', { name: service.nameFr }) : t('services.addOne')}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          <FormFeedback failure={failure} testId="service" />
          {!service && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="service-type">{t('services.type')}</Label>
              <NativeSelect
                id="service-type"
                value={type}
                onChange={(e) => changeType(e.target.value as SchoolServiceType)}
                data-testid="service-type"
              >
                {SERVICE_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {t(`services.types.${value}` as 'services.types.CANTEEN')}
                  </option>
                ))}
              </NativeSelect>
              <FieldErrorText code={err('type')} />
            </div>
          )}
          <FieldText
            id="service-nameFr"
            label={t('services.nameFr')}
            value={nameFr}
            onValueChange={setNameFr}
            error={err('nameFr')}
            maxLength={100}
            dir="ltr"
            lang="fr"
            required
          />
          <FieldText
            id="service-nameAr"
            label={t('services.nameAr')}
            hint={nameAr.trim() ? undefined : t('services.warnNameAr')}
            value={nameAr}
            onValueChange={setNameAr}
            error={err('nameAr')}
            maxLength={100}
            dir="rtl"
            lang="ar"
            optional
          />
          {service && (
            <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => update({ active: !service.active })}
                data-testid="service-toggle"
              >
                {service.active ? t('common.deactivate') : t('common.activate')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={remove}
                data-testid="service-delete"
              >
                {t('common.delete')}
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="service-save">
              {pending ? t('common.saving') : t('common.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
