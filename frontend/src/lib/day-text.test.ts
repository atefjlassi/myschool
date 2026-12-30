import { describe, expect, it } from 'vitest';
import { parseDay, showDay, slashDay } from './day-text';

describe('parseDay', () => {
  it.each([
    ['14/03/2016', '2016-03-14'],
    ['4/3/2016', '2016-03-04'],
    ['14.03.2016', '2016-03-14'],
    ['14-03-2016', '2016-03-14'],
    ['14032016', '2016-03-14'],
    ['2016-03-14', '2016-03-14'],
    [' 14/03/2016 ', '2016-03-14'],
    ['٠٤/٠٣/٢٠١٦', '2016-03-04'],
  ])('%s is a day', (text, day) => {
    expect(parseDay(text)).toBe(day);
  });

  it.each(['', '14/03', '14/03/16', '31/02/2016', '14/13/2016', '14/03/1899', 'demain'])(
    '%j is not a day',
    (text) => {
      expect(parseDay(text)).toBeNull();
    },
  );
});

it('showDay writes the day first and leaves other texts as they are', () => {
  expect(showDay('2016-03-14')).toBe('14/03/2016');
  expect(showDay('14/03')).toBe('14/03');
  expect(showDay('')).toBe('');
});

describe('slashDay', () => {
  it('adds a slash after the day and after the month', () => {
    expect(slashDay('14', '1')).toBe('14/');
    expect(slashDay('14/03', '14/0')).toBe('14/03/');
    expect(slashDay('14/03/2', '14/03/')).toBe('14/03/2');
  });

  it('a slash typed anyway is not doubled', () => {
    expect(slashDay('14//', '14/')).toBe('14/');
  });

  it('adds nothing while the text is erased', () => {
    expect(slashDay('14', '14/')).toBe('14');
  });
});
