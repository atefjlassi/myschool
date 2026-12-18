import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearAllDrafts, draftKey, useFormDraft } from './use-form-draft';

const INITIAL = { label: '2026-2027' };

afterEach(() => sessionStorage.clear());

describe('useFormDraft (AC-11, design §8.6)', () => {
  it('stores input in sessionStorage and restores it after a remount (language switch)', () => {
    const key = draftKey('tenant', 'academic-year', 'e1');
    const first = renderHook(() => useFormDraft(key, INITIAL));
    expect(first.result.current[0]).toEqual(INITIAL);
    act(() => first.result.current[1]({ label: '2027-2028' }));
    expect(first.result.current[0]).toEqual({ label: '2027-2028' });
    expect(JSON.parse(sessionStorage.getItem(key)!)).toEqual({ label: '2027-2028' });
    first.unmount();

    const second = renderHook(() => useFormDraft(key, INITIAL));
    expect(second.result.current[0]).toEqual({ label: '2027-2028' });
    expect(second.result.current[3]).toBe(true);
  });

  it('functional updates and clear on save', () => {
    const key = draftKey('tenant', 'services', null);
    const { result } = renderHook(() => useFormDraft(key, INITIAL));
    act(() => result.current[1]((v) => ({ label: `${v.label}!` })));
    expect(result.current[0]).toEqual({ label: '2026-2027!' });
    act(() => result.current[2]());
    expect(result.current[0]).toEqual(INITIAL);
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('logout clears every wizard draft and nothing else', () => {
    sessionStorage.setItem('other', 'x');
    const { result } = renderHook(() => useFormDraft(draftKey('t', 'levels'), INITIAL));
    act(() => result.current[1]({ label: 'x' }));
    act(() => clearAllDrafts());
    expect(result.current[0]).toEqual(INITIAL);
    expect(sessionStorage.getItem('other')).toBe('x');
    expect(sessionStorage.length).toBe(1);
  });
});
