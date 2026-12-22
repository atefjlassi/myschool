// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buttonVariants } from './button';

describe('buttonVariants (links styled as buttons)', () => {
  it('outline keeps its gray border: the transparent base border is merged away', () => {
    const classes = buttonVariants({ variant: 'outline' }).split(' ');
    expect(classes).toContain('border-gray-300');
    expect(classes).not.toContain('border-transparent');
  });

  it('a caller class wins over the size', () => {
    const classes = buttonVariants({ className: 'h-11' }).split(' ');
    expect(classes).toContain('h-11');
    expect(classes).not.toContain('h-10');
  });

  it('works without arguments', () => {
    expect(buttonVariants()).toContain('bg-brand-500');
  });
});
