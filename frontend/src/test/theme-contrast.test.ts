// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buttonVariants } from '@/components/ui/button';
import { SECTION_HUES } from '@/features/shell/section-hues';
import { contrast, themeNumbers, themeTokens, tint, toLinearRgb } from './theme-colours';

/** WCAG AA: every text colour of the theme reaches 4.5:1 on the grounds the components put it on. */
const AA = 4.5;

it('the formula agrees with known values', () => {
  expect(contrast([0, 0, 0], [1, 1, 1])).toBeCloseTo(21, 5);
  expect(contrast(toLinearRgb(0.556, 0, 0), [1, 1, 1])).toBeCloseTo(4.74, 1);
});

describe.each([
  ['light', ':root', 0.1],
  ['dark', '.dark', 0.2],
] as const)('%s theme', (_, selector, badgeTint) => {
  const theme = { ...themeTokens(':root'), ...themeTokens(selector) };

  it.each([
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['primary-foreground', 'primary'],
    ['secondary-foreground', 'secondary'],
    ['accent-foreground', 'accent'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'card'],
    ['muted-foreground', 'muted'],
    ['sidebar-foreground', 'sidebar'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
    ['sidebar-primary-foreground', 'sidebar-primary'],
    ['sidebar-ring', 'sidebar'],
    ['warning', 'warning-ground'],
    ['chalk', 'board'],
    ['chalk-yellow', 'board'],
  ])('%s on %s', (text, ground) => {
    expect(contrast(theme[text], theme[ground])).toBeGreaterThanOrEqual(AA);
  });

  it('the menu is the blackboard: icons in chalk, the current one in dark on the page', () => {
    expect(theme.sidebar).toEqual(theme.board);
    const numbers = { ...themeNumbers(':root'), ...themeNumbers(selector) };
    for (const hue of Object.values(SECTION_HUES)) {
      const chalk = toLinearRgb(numbers['tint-chalk-l'], numbers['tint-chalk-c'], hue);
      const current = toLinearRgb(numbers['tint-text-l'], numbers['tint-text-c'], hue);
      expect(contrast(chalk, theme.sidebar), `hue ${hue}`).toBeGreaterThanOrEqual(AA);
      expect(contrast(current, theme.background), `hue ${hue}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('text on a tint, whatever the hue of the section or level', () => {
    const {
      'tint-l': l,
      'tint-c': c,
      'tint-text-l': textL,
      'tint-text-c': textC,
    } = themeNumbers(selector);
    const everyFiveDegrees = Array.from({ length: 72 }, (_, i) => i * 5);
    for (const hue of [...everyFiveDegrees, ...Object.values(SECTION_HUES)]) {
      const ratio = contrast(toLinearRgb(textL, textC, hue), toLinearRgb(l, c, hue));
      expect(ratio, `hue ${hue}`).toBeGreaterThanOrEqual(AA);
    }
  });

  it('a destructive button in the footer of a dialog, at rest and under the pointer', () => {
    const footer = tint(theme.muted, theme.popover, 0.5);
    const tints = [
      ...buttonVariants({ variant: 'destructive' }).matchAll(/(?<=^| |:)bg-destructive\/(\d+)/g),
    ].map((m) => Number(m[1]) / 100);
    expect(tints.length).toBeGreaterThanOrEqual(2);
    for (const strength of tints) {
      const ground = tint(theme.destructive, footer, strength);
      expect(contrast(theme.destructive, ground), `${strength}`).toBeGreaterThanOrEqual(AA);
    }
  });

  describe.each(['destructive', 'success', 'warning', 'info'])('%s', (tone) => {
    it.each(['background', 'card'])('as text, in a notice and in a badge on %s', (name) => {
      const ground = theme[name];
      expect(contrast(theme[tone], ground)).toBeGreaterThanOrEqual(AA);
      expect(contrast(theme[tone], tint(theme[tone], ground, 0.1))).toBeGreaterThanOrEqual(AA);
      expect(contrast(theme[tone], tint(theme[tone], ground, badgeTint))).toBeGreaterThanOrEqual(
        AA,
      );
    });
  });
});
