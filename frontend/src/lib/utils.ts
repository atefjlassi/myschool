import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge only knows Tailwind's default scale: an unknown `text-title-sm` is taken for a
 * text colour and dropped when `text-gray-800` follows (the 18px title rendered at 14px). Register
 * the TailAdmin font sizes and shadows of globals.css (ADR-0012) so they merge as sizes/shadows.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        'heading-one',
        'heading-two',
        'heading-three',
        'heading-four',
        'heading-five',
        'heading-six',
        'title-lg',
        'title-sm',
      ],
      shadow: ['theme-xs', 'theme-sm', 'theme-md', 'theme-lg', 'theme-xl', 'focus-ring', 'tooltip'],
    },
  },
});

/** shadcn/ui class merge helper. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
