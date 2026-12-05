import { ORDER_LIST_TAB_IDS, type OrderListQuery, type OrderListTab } from '@cod/shared';
import type { OrderListPage, OrderListPort, OrderTabCount, OrderTabCounts } from '../domain/ports/order-list.port';

/** A tab's count, named by its tab. */
export interface NamedTabCount extends OrderTabCount {
  readonly tab: OrderListTab;
}

/** A list page and, for an unfiltered tab, that tab's count as its total (D4201). */
export interface OrderListAnswer extends OrderListPage {
  readonly totalCount: NamedTabCount | null;
}

/** The query fields that keep a tab whole: the counts honour the stores and excluded statuses (D4202); the rest page. */
const TAB_FIELDS: ReadonlySet<string> = new Set(['tab', 'storeIds', 'excludedStatuses', 'after', 'before', 'limit']);
/** Intake's list shows every state when no tab is named. */
const UNNAMED_TAB: OrderListTab = 'all';

/** The parsed query holds only the fields it was given, so any other field narrows the tab. */
const isUnfiltered = (query: OrderListQuery): boolean => Object.keys(query).every((field) => TAB_FIELDS.has(field));

const named = (counts: OrderTabCounts, tab: OrderListTab): NamedTabCount => ({ tab, ...counts[tab] });

/** The merchant orders list and its tab counts (D4200, D4201): the order-ops face of intake's list. */
export class OrderListService<C> {
  constructor(private readonly orders: OrderListPort<C>) {}

  /** One page of the caller's orders; an unfiltered tab also answers its count as `totalCount`, others none. */
  async list(ctx: C, query: OrderListQuery): Promise<OrderListAnswer> {
    const [page, counts] = await Promise.all([
      this.orders.page(ctx, query),
      isUnfiltered(query) ? this.orders.counts(ctx, query) : undefined,
    ]);
    return { ...page, totalCount: counts === undefined ? null : named(counts, query.tab ?? UNNAMED_TAB) };
  }

  /** Every tab's count within the query's stores and excluded statuses, in tab order. */
  async counts(ctx: C, query: OrderListQuery): Promise<NamedTabCount[]> {
    const counts = await this.orders.counts(ctx, query);
    return ORDER_LIST_TAB_IDS.map((tab) => named(counts, tab));
  }
}
