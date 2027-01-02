/** How a page reads each part of its state from the address; a reader answers nothing for what it cannot read. */
export type UrlReaders<S> = { readonly [K in keyof S]-?: (text: string) => S[K] | undefined };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const urlOneOf =
  <V extends string>(values: readonly V[]) =>
  (text: string): V | undefined =>
    values.find((value) => value === text);

export const urlMatching =
  (pattern: RegExp) =>
  (text: string): string | undefined =>
    pattern.test(text) ? text : undefined;

export const urlDay = urlMatching(DAY);

/** The parts of `state` that hold text, as query parameters. */
export const urlParamsOf = (state: object): Record<string, string> =>
  Object.fromEntries(
    Object.entries(state).flatMap(([key, value]: [string, unknown]) =>
      typeof value === 'string' && value !== '' ? [[key, value]] : [],
    ),
  );

const PLAIN_TYPES: readonly string[] = ['string', 'number', 'boolean'];
const isPlain = (value: unknown): value is string | number | boolean => PLAIN_TYPES.includes(typeof value);

/** A page's state as its address holds it, without what its readers do not know. */
export function readUrlState<S extends object>(readers: UrlReaders<S>, raw: Readonly<Record<string, unknown>>): S {
  const read = Object.entries<(text: string) => unknown>(readers).map(([key, reader]) => {
    const value = raw[key];
    return [key, isPlain(value) ? reader(String(value)) : undefined] as const;
  });
  return urlParamsOf(Object.fromEntries(read)) as S;
}
