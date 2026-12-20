import type { HeldDeviceView, HeldOrderView, SpamPage } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { HELD_DEVICES_TEST_ID, HELD_EMPTY_TEST_ID, HELD_LIST_TEST_ID } from '../constants';
import type { HeldActions } from '../hooks/use-held-actions';
import type { CountMessage } from '../model/held-count';
import { selectedOf, selectionStateOf, withAll, withToggled } from '../model/held-selection';
import { DeviceCard } from './device-card';
import { HeldRows } from './held-rows';
import { SelectionBar } from './held-selection-bar';
import { LoadError, LoadingRows, ShowMore } from './list-states';

type Pages<T> = UseInfiniteQueryResult<InfiniteData<SpamPage<T>>>;

/** Every row of the pages read so far. */
export const rowsOf = <T,>(query: Pages<T>): readonly T[] => query.data?.pages.flatMap((page) => page.items) ?? [];

/** Loading, error and empty, in that order; null once there are rows to show. */
function QueryState<T>({ query, narrowed }: { readonly query: Pages<T>; readonly narrowed: boolean }): ReactNode {
  const { i18n } = useLingui();
  if (query.isError && query.data === undefined) {
    return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  }
  if (query.data === undefined) return <LoadingRows />;
  if (rowsOf(query).length > 0) return null;
  if (narrowed) {
    return (
      <p data-testid={HELD_EMPTY_TEST_ID} className="text-muted-foreground py-8 text-center text-sm">
        {i18n._('spam.no-match')}
      </p>
    );
  }
  return (
    <EmptyState
      data-testid={HELD_EMPTY_TEST_ID}
      title={i18n._('spam.empty-title')}
      description={i18n._('spam.empty')}
    />
  );
}

/** A list whose rows show while the next filter loads, marked busy for assistive tech. */
function Busy({ query, children }: { readonly query: Pages<unknown>; readonly children: ReactNode }) {
  return (
    <div aria-busy={query.isFetching} className="grid gap-4">
      {children}
      <ShowMore
        hasMore={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onMore={() => void query.fetchNextPage()}
      />
    </div>
  );
}

interface HeldListProps {
  readonly query: Pages<HeldOrderView>;
  readonly narrowed: boolean;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly actions: HeldActions;
  /** Set when the rows span several stores, so each names its store. */
  readonly storeNames: ReadonlyMap<string, string> | null;
  /** The count line over the list, from how many rows are shown and whether more wait. */
  readonly countOf: (shown: number, hasMore: boolean) => CountMessage;
  readonly ticked: ReadonlySet<string>;
  readonly onTicked: (ticked: ReadonlySet<string>) => void;
}

/** The List view: the count and bulk bar, then the held submits of the filter. */
export function HeldList({ query, narrowed, countOf, ticked, onTicked, ...rows }: HeldListProps): ReactNode {
  const orders = rowsOf(query);
  const onTickAll = (on: boolean): void => {
    onTicked(withAll(orders, on));
  };
  return (
    <div data-testid={HELD_LIST_TEST_ID}>
      {orders.length === 0 ? (
        <QueryState query={query} narrowed={narrowed} />
      ) : (
        <Busy query={query}>
          <SelectionBar
            count={countOf(orders.length, query.hasNextPage)}
            selected={selectedOf(orders, ticked)}
            state={selectionStateOf(orders, ticked)}
            canManage={rows.canManage}
            busy={rows.busy}
            actions={rows.actions}
            onTickAll={onTickAll}
            onDone={(failed) => {
              onTicked(new Set(failed.map(({ id }) => id)));
            }}
          />
          <HeldRows
            orders={orders}
            {...rows}
            ticked={ticked}
            onTick={(id, on) => {
              // Ticks on rows since gone do not count against the cap.
              onTicked(withToggled(new Set(selectedOf(orders, ticked).map((order) => order.id)), id, on));
            }}
            onTickAll={onTickAll}
          />
        </Busy>
      )}
    </div>
  );
}

interface DeviceListProps {
  readonly query: Pages<HeldDeviceView>;
  readonly narrowed: boolean;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly onShowOrders: (deviceKey: string) => void;
  readonly actions: Pick<HeldActions, 'canBlock' | 'setBlocking'>;
}

/** The By-device view: one card per device with held submits, the newest first; Block for callers who may block. */
export function DeviceList({ query, narrowed, canManage, actions, ...card }: DeviceListProps): ReactNode {
  const devices = rowsOf(query);
  const onBlock = (view: HeldDeviceView): void => {
    actions.setBlocking({ deviceKeys: [view.deviceKey], ticked: false });
  };
  return (
    <div data-testid={HELD_DEVICES_TEST_ID}>
      {devices.length === 0 ? (
        <QueryState query={query} narrowed={narrowed} />
      ) : (
        <Busy query={query}>
          <ul className="grid gap-3 lg:grid-cols-2">
            {devices.map((view) => (
              <li key={view.deviceKey}>
                <DeviceCard view={view} {...card} canManage={canManage && actions.canBlock} onBlock={onBlock} />
              </li>
            ))}
          </ul>
        </Busy>
      )}
    </div>
  );
}
