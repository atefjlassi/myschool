import {
  BanknoteIcon,
  BookOpenIcon,
  GraduationCapIcon,
  LayoutGridIcon,
  type LucideIcon,
  SchoolIcon,
  Settings2Icon,
  UsersIcon,
  UtensilsIcon,
  WalletIcon,
} from 'lucide-react';
import { tint } from '@/lib/tint';
import type { SectionKey } from './nav-items';
import { SECTION_HUES } from './section-hues';

const ICONS: Record<SectionKey, LucideIcon> = {
  home: LayoutGridIcon,
  students: GraduationCapIcon,
  families: UsersIcon,
  payments: BanknoteIcon,
  classes: SchoolIcon,
  myClasses: BookOpenIcon,
  services: UtensilsIcon,
  feePlan: WalletIcon,
  settings: Settings2Icon,
};

/** Icon of a section in the menu, in chalk of its colour. The current page is on a light tab: dark there. */
export function NavIcon({ section }: { section: SectionKey }) {
  const Icon = ICONS[section];
  return (
    <span
      aria-hidden
      style={tint(SECTION_HUES[section])}
      className="shrink-0 text-tint-chalk group-data-active/menu-button:text-tint-foreground"
    >
      <Icon />
    </span>
  );
}

/** Icon of a section in a page, on a notebook cover of its colour. */
export function SectionIcon({ section }: { section: SectionKey }) {
  const Icon = ICONS[section];
  return (
    <span
      aria-hidden
      style={tint(SECTION_HUES[section])}
      className="flex size-7 shrink-0 items-center justify-center rounded-md border-s-3 border-tint-line bg-tint text-tint-foreground"
    >
      <Icon className="size-4" />
    </span>
  );
}
