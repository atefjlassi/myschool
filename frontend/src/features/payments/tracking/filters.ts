import { isPlainDate } from '@/lib/dates';
import {
  CHEQUE_GROUPS,
  type ChequeGroup,
  LATE_DAYS,
  type LateDays,
  type PaymentMethod,
} from '../types';

/**
 * URL filters of the payment table, "Impayés" and "Chèques et traites" (F-106). The search text is
 * personal data: it never goes in the URL.
 */
type Search = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const id = (value: string | string[] | undefined) => {
  const text = one(value);
  return text && UUID.test(text) ? text : undefined;
};
const pageOf = (value: string | string[] | undefined) => {
  const page = Number(one(value) ?? 0);
  return Number.isInteger(page) && page > 0 ? page : 0;
};

/** What the table shows. */
export type GridPlace = { year?: string; level?: string; schoolClass?: string };
export const gridPlace = (sp: Search): GridPlace => ({
  year: id(sp.year),
  level: id(sp.level),
  schoolClass: id(sp.class),
});

export const SITUATIONS = ['rejected', 'former'] as const;
export type LateFilters = {
  level?: string;
  schoolClass?: string;
  lateDays?: LateDays;
  situation?: (typeof SITUATIONS)[number];
  sort: 'late,desc' | 'lateSince,asc';
  page: number;
};

export function lateFilters(sp: Search): LateFilters {
  return {
    level: id(sp.level),
    schoolClass: id(sp.class),
    lateDays: LATE_DAYS.find((d) => d === one(sp.late)),
    situation: SITUATIONS.find((s) => s === one(sp.situation)),
    sort: one(sp.sort) === 'oldest' ? 'lateSince,asc' : 'late,desc',
    page: pageOf(sp.page),
  };
}

/** The filters as the API takes them, without the page and the order. */
export const lateQuery = (f: Omit<LateFilters, 'sort' | 'page'>) => ({
  offeredLevelId: f.level,
  schoolClassId: f.schoolClass,
  lateDays: f.lateDays,
  rejectedCheque: f.situation === 'rejected' || undefined,
  former: f.situation === 'former' || undefined,
});

export type ChequeFilters = {
  group: ChequeGroup;
  method?: Extract<PaymentMethod, 'CHEQUE' | 'BILL_OF_EXCHANGE'>;
  bank?: string;
  from?: string;
  to?: string;
  page: number;
};

export function chequeFilters(sp: Search): ChequeFilters {
  const [method, bank, from, to] = [sp.method, sp.bank, sp.from, sp.to].map(one);
  return {
    group: CHEQUE_GROUPS.find((g) => g === one(sp.group)) ?? 'TO_DEPOSIT',
    method: method === 'CHEQUE' || method === 'BILL_OF_EXCHANGE' ? method : undefined,
    bank: bank?.trim() && bank.length <= 100 ? bank : undefined,
    from: isPlainDate(from) ? from : undefined,
    to: isPlainDate(to) ? to : undefined,
    page: pageOf(sp.page),
  };
}
