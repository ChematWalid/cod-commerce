export type UrlReaders<S> = { readonly [K in keyof S]-?: (text: string) => S[K] | undefined };

const CORE_ID = /^\d+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const oneOf =
  <V extends string>(values: readonly V[]) =>
  (text: string): V | undefined =>
    values.find((value) => value === text);

const matching =
  (pattern: RegExp) =>
  (text: string): string | undefined =>
    pattern.test(text) ? text : undefined;

export const anId = matching(CORE_ID);
export const aDay = matching(DAY);
export const anyText = (text: string): string => text;

export const ALL_STORES = 'all';
export type StoresChoice = typeof ALL_STORES;

export const paramsOf = (state: object): Record<string, string> =>
  Object.fromEntries(
    Object.entries(state).flatMap(([key, value]: [string, unknown]) =>
      typeof value === 'string' && value !== '' ? [[key, value]] : [],
    ),
  );

export function readUrl<S extends object>(readers: UrlReaders<S>, raw: Readonly<Record<string, unknown>>): S {
  const read = Object.entries<(text: string) => unknown>(readers).map(([key, reader]) => {
    const value = raw[key];
    const isText = typeof value === 'string' || typeof value === 'number';
    return [key, isText ? reader(String(value)) : undefined] as const;
  });
  return paramsOf(Object.fromEntries(read)) as S;
}

const KEEPS_THE_PAGE: ReadonlySet<string> = new Set(['cursor', 'panel']);

export function withChange<S extends { readonly cursor?: string }>(state: S, change: Partial<S>): S {
  const isSamePage = Object.keys(change).every((key) => KEEPS_THE_PAGE.has(key));
  return { ...state, ...(isSamePage ? {} : { cursor: undefined }), ...change };
}
