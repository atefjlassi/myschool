import type { components } from '@/lib/api/schema';

type S = components['schemas'];
export type OpeningBalanceList = S['OpeningBalanceList'];
export type OpeningBalanceStudent = S['OpeningBalanceStudent'];
export type OpeningBalance = S['OpeningBalance'];
export type OpeningBalanceKind = S['OpeningBalanceKind'];
export type OpeningBalanceEffect = S['OpeningBalanceEffect'];
export type OpeningBalanceRow = S['OpeningBalanceRow'];
export type OpeningBalanceSaved = S['OpeningBalanceSaved'];
export type OpeningBalanceChangePage = S['OpeningBalanceChangePage'];
export type FilePreview = S['OpeningBalanceFilePreview'];
export type FileRow = S['OpeningBalanceFileRow'];
export type FileColumn = S['OpeningBalanceFileColumn'];
export type StudentOpeningBalance = S['StudentOpeningBalance'];

/** Limits of the API (F-110 AC-31). */
export const MAX_ROWS = 3000;
export const MAX_EFFECTS = 100;

export type SaveResult =
  | { ok: true; saved: OpeningBalanceSaved }
  | { ok: false; code?: string; fieldErrors?: Record<string, string> };
