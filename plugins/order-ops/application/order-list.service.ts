import { ORDER_LIST_TAB_IDS, type OrderListQuery, type OrderListTab } from '@cod/shared';
import { MS_PER_SECOND, ORDER_OPS_SPANS } from '../domain/constants';
import { searchKindOf } from '../domain/order-signals';
import type { ListKind, OrderOpsMeter } from '../domain/ports/order-ops-meter.port';
import type {
  OrderListPage,
  OrderListPort,
  OrderListStandings,
  OrderTabCount,
  OrderTabCounts,
} from '../domain/ports/order-list.port';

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
  constructor(
    private readonly orders: OrderListPort<C>,
    private readonly meter: OrderOpsMeter,
    private readonly standings: OrderListStandings<C>,
  ) {}

  /** One page of the caller's orders; an unfiltered tab also answers its count as `totalCount`, others none. */
  list(ctx: C, query: OrderListQuery): Promise<OrderListAnswer> {
    return this.observed(ctx, query, 'list', async () => {
      const [page, counts] = await Promise.all([
        this.orders.page(ctx, query),
        isUnfiltered(query) ? this.orders.counts(ctx, query) : undefined,
      ]);
      const totalCount = counts === undefined ? null : named(counts, query.tab ?? UNNAMED_TAB);
      return { ...(await this.withStandings(ctx, page)), totalCount };
    });
  }

  /** Each row with its buyer's `standing` (null when none shows), read once for the whole page. */
  private async withStandings(ctx: C, page: OrderListPage): Promise<OrderListPage> {
    // shortcut: rows carry no isMasked until P9.S1; skip masked rows here then.
    const phoneOf = (row: OrderListPage['items'][number]): string => String(row['phoneE164']);
    const standings = await this.standings.of(ctx, page.items.map(phoneOf));
    return { ...page, items: page.items.map((row) => ({ ...row, standing: standings.get(phoneOf(row)) ?? null })) };
  }

  /** Every tab's count within the query's stores and excluded statuses, in tab order. */
  counts(ctx: C, query: OrderListQuery): Promise<NamedTabCount[]> {
    return this.observed(ctx, query, 'counts', async () => {
      const counts = await this.orders.counts(ctx, query);
      return ORDER_LIST_TAB_IDS.map((tab) => named(counts, tab));
    });
  }

  /** `work` in a span and its duration on the histogram, a refusal or fault included. */
  private async observed<T>(ctx: C, query: OrderListQuery, kind: ListKind, work: () => Promise<T>): Promise<T> {
    const labels = { kind, search: searchKindOf(query.q), reach: this.orders.reachOf(ctx) };
    const started = performance.now();
    try {
      return await this.meter.span(ORDER_OPS_SPANS.LIST, labels, work);
    } finally {
      this.meter.listQuery(labels, (performance.now() - started) / MS_PER_SECOND);
    }
  }
}
