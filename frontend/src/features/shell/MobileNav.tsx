'use client';

import { MenuIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { BrandMark } from './BrandMark';
import { NavList } from './NavList';
import type { NavItem } from './nav-items';

/** < 768 px: the menu opens in a Sheet from the inline start (AC-21). */
export function MobileNav({ items }: { items: NavItem[] }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={t('shell.openNavigation')}
            data-testid="mobile-nav-trigger"
          />
        }
      >
        <MenuIcon />
      </SheetTrigger>
      <SheetContent
        side="start"
        closeLabel={t('shell.closeNavigation')}
        aria-describedby={undefined}
        data-testid="mobile-nav"
        className="gap-0 rounded-e-3xl border-e-0! bg-sidebar text-sidebar-foreground"
      >
        <SheetHeader>
          <SheetTitle>
            <BrandMark />
          </SheetTitle>
        </SheetHeader>
        <nav aria-label={t('shell.navigation')} className="overflow-y-auto px-3 py-2">
          <NavList items={items} onNavigate={() => setOpen(false)} />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
