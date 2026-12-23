// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { editableAmount, formatAmount, formatDifference, formatMoney, parseAmount } from './money';

const plain = (s: string) => s.replace(/[\u2066\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');

describe('money (text amounts, 3 decimals)', () => {
  it('groups thousands and uses a comma, in both languages', () => {
    expect(plain(formatAmount('674936.000'))).toBe('674 936,000');
    expect(plain(formatAmount('1234567.050'))).toBe('1 234 567,050');
    expect(plain(formatMoney('252.000', 'fr'))).toBe('252,000 DT');
    expect(plain(formatMoney('252.000', 'ar'))).toBe('252,000 د.ت');
  });

  it('keeps the digits left to right inside Arabic text', () => {
    expect(formatMoney('252.000', 'ar')).toMatch(/^\u2066252,000\u2069/);
  });

  it('shows the sign of a difference, except for zero', () => {
    expect(plain(formatDifference('28.000', 'fr'))).toBe('+28,000 DT');
    expect(plain(formatDifference('-28.000', 'fr'))).toBe('−28,000 DT');
    expect(plain(formatDifference('0.000', 'fr'))).toBe('0,000 DT');
  });

  it.each([
    ['280', '280.000'],
    ['280,5', '280.500'],
    ['280.05', '280.050'],
    [' 1 200,500 ', '1200.500'],
    ['007', '7.000'],
    ['0', '0.000'],
  ])('reads %j as %s', (typed, value) => {
    expect(parseAmount(typed)).toBe(value);
  });

  it.each(['', '-5', '12,3456', 'abc', '1e3', '1,2,3', '1234567890'])('refuses %j', (typed) => {
    expect(parseAmount(typed)).toBeNull();
  });

  it('gives back what a user would type', () => {
    expect(editableAmount('280.000')).toBe('280');
    expect(editableAmount('280.500')).toBe('280,500');
  });
});
