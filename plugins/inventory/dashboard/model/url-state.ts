import { urlMatching } from '@cod/shared';

const CORE_ID = /^\d+$/;

export const anId = urlMatching(CORE_ID);
export const anyText = (text: string): string => text;

export const ALL_STORES = 'all';
export type StoresChoice = typeof ALL_STORES;

export interface PagePosition {
  readonly after?: string;
  readonly before?: string;
}

export const FIRST_PAGE = { after: undefined, before: undefined } as const;

const KEEPS_THE_PAGE: ReadonlySet<string> = new Set(['after', 'before', 'panel']);

export function withChange<S extends PagePosition>(state: S, change: Partial<S>): S {
  const isSamePage = Object.keys(change).every((key) => KEEPS_THE_PAGE.has(key));
  return { ...state, ...(isSamePage ? {} : FIRST_PAGE), ...change };
}

interface ListAnswer {
  readonly count: number;
  readonly isFetching: boolean;
  readonly isPlaceholder: boolean;
}

export type PageStep = 'rows' | 'empty' | 'wait' | 'first-page';

export function pageStepOf({ after, before }: PagePosition, answer: ListAnswer): PageStep {
  if (answer.count > 0) return 'rows';
  if (answer.isPlaceholder) return 'wait';
  if (after === undefined && before === undefined) return 'empty';
  return answer.isFetching ? 'wait' : 'first-page';
}
