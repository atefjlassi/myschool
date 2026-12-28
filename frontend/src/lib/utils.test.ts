// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('the last of two conflicting classes wins', () => {
    expect(cn('h-8 px-2', 'px-4')).toBe('h-8 px-4');
    expect(cn('text-sm text-muted-foreground', 'text-base')).toBe(
      'text-muted-foreground text-base',
    );
  });

  it('keeps the size of a secondary line next to a text colour', () => {
    expect(cn('meta-line', 'text-warning')).toBe('meta-line text-warning');
  });

  it('drops what is false', () => {
    expect(cn('flex', false, undefined, null, 'gap-2')).toBe('flex gap-2');
  });
});
