import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearAllDrafts,
  DraftScopeProvider,
  draftKey,
  scopedDraftKey,
  useFormDraft,
} from './use-form-draft';

const INITIAL = { label: '2026-2027' };

const as = (userId: string) => ({
  wrapper: ({ children }: { children: ReactNode }) =>
    createElement(DraftScopeProvider, { userId }, children),
});

afterEach(() => sessionStorage.clear());

describe('useFormDraft (AC-11, design §8.6)', () => {
  it('stores input in sessionStorage and restores it after a remount (language switch)', () => {
    const key = draftKey('tenant', 'academic-year', 'e1');
    const first = renderHook(() => useFormDraft(key, INITIAL), as('user-1'));
    expect(first.result.current[0]).toEqual(INITIAL);
    act(() => first.result.current[1]({ label: '2027-2028' }));
    expect(first.result.current[0]).toEqual({ label: '2027-2028' });
    expect(JSON.parse(sessionStorage.getItem(scopedDraftKey('user-1', key))!)).toEqual({
      label: '2027-2028',
    });
    first.unmount();

    const second = renderHook(() => useFormDraft(key, INITIAL), as('user-1'));
    expect(second.result.current[0]).toEqual({ label: '2027-2028' });
    expect(second.result.current[3]).toBe(true);
  });

  it('keys include the signed-in user: another account on the same tab never sees the draft', () => {
    const key = draftKey('tenant', 'organization', '3');
    expect(scopedDraftKey('user-1', key)).toBe('myschool.draft.user-1.tenant.organization.3');
    const owner = renderHook(() => useFormDraft(key, INITIAL), as('user-1'));
    act(() => owner.result.current[1]({ label: 'typed by user 1' }));
    const other = renderHook(() => useFormDraft(key, INITIAL), as('user-2'));
    expect(other.result.current[0]).toEqual(INITIAL);
    expect(other.result.current[3]).toBe(false);
  });

  it('functional updates and clear on save', () => {
    const key = draftKey('tenant', 'services', null);
    const { result } = renderHook(() => useFormDraft(key, INITIAL), as('user-1'));
    act(() => result.current[1]((v) => ({ label: `${v.label}!` })));
    expect(result.current[0]).toEqual({ label: '2026-2027!' });
    act(() => result.current[2]());
    expect(result.current[0]).toEqual(INITIAL);
    expect(sessionStorage.getItem(scopedDraftKey('user-1', key))).toBeNull();
  });

  it('logout clears every wizard draft of every user and nothing else', () => {
    sessionStorage.setItem('other', 'x');
    const a = renderHook(() => useFormDraft(draftKey('t', 'levels'), INITIAL), as('user-1'));
    const b = renderHook(() => useFormDraft(draftKey('t', 'levels'), INITIAL), as('user-2'));
    act(() => a.result.current[1]({ label: 'x' }));
    act(() => b.result.current[1]({ label: 'y' }));
    act(() => clearAllDrafts());
    expect(a.result.current[0]).toEqual(INITIAL);
    expect(b.result.current[0]).toEqual(INITIAL);
    expect(sessionStorage.getItem('other')).toBe('x');
    expect(sessionStorage.length).toBe(1);
  });
});
