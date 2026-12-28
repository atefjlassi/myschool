// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  displayName,
  establishmentName,
  familyLastName,
  initials,
  nameGaps,
  otherName,
} from './names';
import { formatPhone, normalizePhone, searchQuery } from './phone';

describe('phone (AC-4, design Q9/G9)', () => {
  it.each([
    ['98 123 456', '+21698123456'],
    ['0021698123456', '+21698123456'],
    ['+216 98 123 456', '+21698123456'],
    ['98123456', '+21698123456'],
    ['98.123.456', '+21698123456'],
    ['+33 6 12 34 56 78', '+33612345678'],
    ['0033612345678', '+33612345678'],
  ])('normalizes %s to %s', (raw, e164) => {
    expect(normalizePhone(raw)).toBe(e164);
  });

  it.each(['9812345', '21698123456', '+216 98 123 45', 'abc', '', '+2169812345678'])(
    'rejects %s (phone.invalid, Gate 2: 216… without +/00)',
    (raw) => {
      expect(normalizePhone(raw)).toBeNull();
    },
  );

  it('shows Tunisian numbers grouped and foreign ones as stored', () => {
    expect(formatPhone('+21698123456')).toBe('+216 98 123 456');
    expect(formatPhone('+33612345678')).toBe('+33612345678');
    expect(formatPhone(null)).toBe('');
  });

  it('sends a digit query without separators, other queries trimmed', () => {
    expect(searchQuery(' 98 12 ')).toBe('9812');
    expect(searchQuery('98.12-34')).toBe('981234');
    expect(searchQuery('  ben salah ')).toBe('ben salah');
    expect(searchQuery('OL-0001')).toBe('OL-0001');
  });
});

describe('names (design §3 "Name display", Q10, AC-19)', () => {
  const both = {
    lastNameFr: 'Ben Salah',
    firstNameFr: 'Yassine',
    lastNameAr: 'بن صالح',
    firstNameAr: 'ياسين',
  };

  it('lists show "Nom Prénom", titles "Prénom Nom", in the UI language', () => {
    expect(displayName(both, 'fr')).toEqual({
      text: 'Ben Salah Yassine',
      script: 'fr',
      fallback: false,
    });
    expect(displayName(both, 'fr', 'natural').text).toBe('Yassine Ben Salah');
    expect(displayName(both, 'ar')).toEqual({
      text: 'بن صالح ياسين',
      script: 'ar',
      fallback: false,
    });
    expect(otherName(both, 'fr')?.text).toBe('بن صالح ياسين');
    expect(otherName(both, 'ar', 'natural')?.text).toBe('Yassine Ben Salah');
  });

  it('falls back to the other script, flagged, with no second line', () => {
    const arOnly = { lastNameAr: 'الزواري', firstNameAr: 'سلمى' };
    expect(displayName(arOnly, 'fr')).toEqual({
      text: 'الزواري سلمى',
      script: 'ar',
      fallback: true,
    });
    expect(otherName(arOnly, 'fr')).toBeNull();
    expect(displayName({ lastNameFr: 'Mansouri', firstNameFr: 'Adam' }, 'ar').fallback).toBe(true);
  });

  it('initials: first and last word in French, the first letter in Arabic', () => {
    expect(initials(both, 'fr')).toBe('YS');
    expect(initials(both, 'ar')).toBe('ي');
    expect(initials({ firstNameFr: 'adam' }, 'fr')).toBe('A');
    expect(initials({ firstNameAr: 'سلمى', lastNameAr: 'الزواري' }, 'fr')).toBe('س');
    expect(initials({}, 'fr')).toBe('');
  });

  it('names the family after the primary guardian last name', () => {
    expect(familyLastName(both, 'fr')).toBe('Ben Salah');
    expect(familyLastName(both, 'ar')).toBe('بن صالح');
    expect(familyLastName({ lastNameAr: 'الزواري' }, 'fr')).toBe('الزواري');
  });

  it('reports the missing script once a name is typed (AC-6)', () => {
    expect(nameGaps({})).toEqual([]);
    expect(nameGaps({ lastNameFr: 'Ben', firstNameFr: 'Ali' })).toEqual(['NAME_AR']);
    expect(nameGaps({ lastNameAr: 'بن' })).toEqual(['NAME_FR', 'NAME_AR']);
  });

  it('establishment name in the UI language', () => {
    expect(establishmentName({ nameFr: 'École', nameAr: 'مدرسة' }, 'ar')).toBe('مدرسة');
    expect(establishmentName({ nameFr: 'École', nameAr: null }, 'ar')).toBe('École');
  });
});
