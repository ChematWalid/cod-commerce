import { type OrderListQuery, type OrderListTab, orderListQuerySchema } from '@cod/shared';

/** The tab the page opens on: the orders that need an agent now (D4218). */
export const DEFAULT_ORDER_TAB: OrderListTab = 'to-confirm';

/** Fields that move through the list without narrowing it. */
const PLAIN_FIELDS: ReadonlySet<string> = new Set(['tab', 'after', 'before', 'limit']);

type RawSearch = Readonly<Record<string, unknown>>;
type TextParams = Readonly<Record<string, string>>;

/** The router parses `?n=2&on=true` into numbers and booleans; the schema reads the text form, as the API does. */
function textOf(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (!Array.isArray(value)) return undefined;
  return value
    .map(textOf)
    .filter((part) => part !== undefined)
    .join(',');
}

function textParamsOf(raw: RawSearch): TextParams {
  const entries = Object.entries(raw).map(([name, value]) => [name, textOf(value)] as const);
  return Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => !!entry[1]));
}

/**
 * The list state a page URL holds, read with the same schema as `GET /orders` (D4214). A param that fails a rule is
 * dropped and the rest kept; a URL no param of which survives reads as the defaults.
 */
export function parseOrderListSearch(raw: RawSearch): OrderListQuery {
  const params = textParamsOf(raw);
  const first = orderListQuerySchema.safeParse(params);
  if (first.success) return first.data;
  const refused = new Set(first.error.issues.map((issue) => String(issue.path[0])));
  const kept = Object.fromEntries(Object.entries(params).filter(([name]) => !refused.has(name)));
  const second = orderListQuerySchema.safeParse(kept);
  return second.success ? second.data : {};
}

function withoutUndefined(query: Readonly<Record<string, unknown>>): OrderListQuery {
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined));
}

/** The query string fields of `query`: lists joined by commas, booleans and numbers as text. */
export function listParamsOf(query: OrderListQuery): Record<string, string> {
  const params = { tab: DEFAULT_ORDER_TAB, ...withoutUndefined(query) };
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => [name, Array.isArray(value) ? value.join(',') : String(value)]),
  );
}

/** What the page URL carries for `query`: the default tab is left out, so the plain page keeps a plain URL. */
export function searchOf(query: OrderListQuery): Record<string, string> {
  const { tab, ...rest } = listParamsOf(query);
  return tab === undefined || tab === DEFAULT_ORDER_TAB ? rest : { tab, ...rest };
}

/** `query` with `change` applied. Any change but a page move returns to the first page. */
export function withListChange(query: OrderListQuery, change: Partial<OrderListQuery>): OrderListQuery {
  const movesPage = 'after' in change || 'before' in change;
  const reset = movesPage ? {} : { after: undefined, before: undefined };
  return withoutUndefined({ ...query, ...reset, ...change });
}

/** The tab alone: search, filters and position cleared (the "Clear filters" action). */
export function withoutFilters(query: OrderListQuery): OrderListQuery {
  return withoutUndefined({ tab: query.tab });
}

/** Whether search or a filter narrows the tab, so an empty result needs "no match" rather than the tab's own copy. */
export const isNarrowed = (query: OrderListQuery): boolean =>
  Object.keys(query).some((field) => !PLAIN_FIELDS.has(field));
