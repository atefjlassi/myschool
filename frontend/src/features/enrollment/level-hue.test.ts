// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { levelHue } from './level-hue';

const hues = (codes: string[]) => codes.map(levelHue);

describe('levelHue', () => {
  it.each([
    ['primaire with preschool', ['PS', 'MS', 'GS', '1B', '2B', '3B', '4B', '5B', '6B']],
    ['collège and lycée', ['7B', '8B', '9B', '1S', '2S', '3S', '4S']],
  ])('%s: each level has its own colour', (_, codes) => {
    expect(new Set(hues(codes)).size).toBe(codes.length);
    expect(hues(codes)).not.toContain(null);
  });

  it('the sections of a level share its colour', () => {
    expect(new Set(hues(['3', '3M', '3SE', '3T', '3EG', '3SP'])).size).toBe(1);
  });

  it('small letters and spaces do not matter', () => {
    expect(levelHue(' 5b ')).toBe(levelHue('5B'));
  });

  it.each([null, undefined, '', 'CLIS', '0'])('no colour for %j', (code) => {
    expect(levelHue(code)).toBeNull();
  });
});
