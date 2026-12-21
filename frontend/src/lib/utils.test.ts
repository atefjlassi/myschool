// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn (tailwind-merge with the TailAdmin scale)', () => {
  it('keeps a TailAdmin font size next to a text colour (the 14px page-title bug)', () => {
    expect(cn('text-heading-six font-semibold text-gray-800')).toBe(
      'text-heading-six font-semibold text-gray-800',
    );
    expect(cn('text-title-sm', 'text-gray-800')).toBe('text-title-sm text-gray-800');
  });

  it('still merges conflicting sizes and shadows', () => {
    expect(cn('text-title-sm', 'text-heading-six')).toBe('text-heading-six');
    expect(cn('text-sm', 'text-title-lg')).toBe('text-title-lg');
    expect(cn('shadow-theme-xs', 'shadow-none')).toBe('shadow-none');
  });
});
