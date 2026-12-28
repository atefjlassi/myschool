'use client';

import { ChevronDownIcon, LogOutIcon, ShieldIcon } from 'lucide-react';
import NextLink from 'next/link';
import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
import { clearAllDrafts } from '@/components/use-form-draft';
import { PLATFORM_CONSOLE_PATH } from './nav-items';
import { ThemeMenuItems } from './ThemeMenuItems';

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || '?'
  );
}

/**
 * User menu (AC-21): name, roles in the active organization, logout. Logout is a plain form POST
 * to /auth/logout (Origin-checked route handler), kept outside the menu portal so it survives the
 * menu closing.
 */
export function UserMenu({
  displayName,
  roleLabels,
  platformAdmin = false,
}: {
  displayName: string;
  roleLabels: string;
  /** Shows the "platform console" entry (cosmetic: the console layout checks the role). */
  platformAdmin?: boolean;
}) {
  const t = useTranslations('shell');
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <>
      <form ref={formRef} action="/auth/logout" method="post" className="hidden" />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              className="h-10 px-1.5"
              aria-label={t('userMenu')}
              data-testid="user-menu"
            />
          }
        >
          <Avatar>
            <AvatarFallback>{initials(displayName)}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-52 min-w-0 flex-col text-start leading-tight sm:flex">
            <span className="truncate">{displayName}</span>
            {roleLabels && <span className="truncate meta-line">{roleLabels}</span>}
          </span>
          <ChevronDownIcon data-icon="inline-end" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              <span data-testid="user-menu-name">{displayName}</span>
              {roleLabels && (
                <span
                  data-testid="user-menu-roles"
                  className="text-xs font-normal text-muted-foreground"
                >
                  {roleLabels}
                </span>
              )}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <ThemeMenuItems />
          <DropdownMenuSeparator />
          {platformAdmin && (
            <DropdownMenuItem
              render={<NextLink href={PLATFORM_CONSOLE_PATH} />}
              data-testid="platform-console-link"
            >
              <ShieldIcon />
              {t('platformConsole')}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            data-testid="logout"
            onClick={() => {
              // F-101 AC-11: unsaved wizard drafts never outlive the session.
              clearAllDrafts();
              formRef.current?.requestSubmit();
            }}
          >
            <LogOutIcon className="rtl:rotate-180" />
            {t('logout')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
