'use client';

import { MoonIcon, SunIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { applyTheme, currentTheme, themeFrom } from './theme';

/** Light / dark choice. It mounts when the menu opens, so it can read the page's current theme. */
export function ThemeMenuItems() {
  const t = useTranslations('shell.theme');
  const [theme, setTheme] = useState(currentTheme);
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t('label')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={theme}
        onValueChange={(value) => {
          const next = themeFrom(value);
          applyTheme(next);
          setTheme(next);
        }}
      >
        <DropdownMenuRadioItem value="light" data-testid="theme-light">
          <SunIcon />
          {t('light')}
        </DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark" data-testid="theme-dark">
          <MoonIcon />
          {t('dark')}
        </DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}
