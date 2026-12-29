'use client';

import { ResultToast } from '@/components/ResultToast';
import { Building2Icon, CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { organizationName } from '@/features/me/org-name';
import type { components } from '@/lib/api/schema';
import { switchTenant } from './actions';

type Organization = components['schemas']['OrganizationSummary'];

/** Header organization switcher (AC-21/23): rendered only for users with ≥ 2 organizations. */
export function TenantSwitcher({
  organizations,
  activeTenantId,
}: {
  organizations: Organization[];
  activeTenantId: string | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [errorCode, setErrorCode] = useState<string | null>(null);

  if (organizations.length < 2) return null;

  function select(organizationId: string) {
    if (organizationId === activeTenantId) return;
    setErrorCode(null);
    startTransition(async () => {
      const result = await switchTenant({ organizationId, tenantId: activeTenantId });
      if (result) setErrorCode(result.code);
    });
  }

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pending}
          render={
            <Button
              variant="outline"
              aria-label={t('shell.tenantSwitcher.label')}
              data-testid="tenant-switcher"
            />
          }
        >
          <Building2Icon data-icon="inline-start" />
          <span className="hidden sm:inline">
            {pending ? t('shell.tenantSwitcher.switching') : t('shell.tenantSwitcher.label')}
          </span>
          <ChevronDownIcon data-icon="inline-end" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t('shell.tenantSwitcher.label')}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {organizations.map((org) => {
            const active = org.id === activeTenantId;
            return (
              <DropdownMenuItem
                key={org.id}
                data-testid={`tenant-option-${org.id}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => select(org.id)}
              >
                <span className="flex-1">{organizationName(org, locale)}</span>
                {active && <CheckIcon aria-label={t('shell.tenantSwitcher.current')} />}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {errorCode && (
        <ResultToast
          tone="destructive"
          text={t(`errors.codes.${errorCode}` as 'errors.codes.unknown')}
          testId="tenant-switch-error"
        />
      )}
    </div>
  );
}
