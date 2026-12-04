import type { HeldDeviceView, HeldOrderView, SpamPage } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { EmptyState } from '@vendure/dashboard';
import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { HELD_DEVICES_TEST_ID, HELD_EMPTY_TEST_ID, HELD_LIST_TEST_ID } from '../constants';
import { DeviceCard } from './device-card';
import { HeldRows, type HeldRowsProps } from './held-rows';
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

type HeldListProps = Omit<HeldRowsProps, 'orders'> & {
  readonly query: Pages<HeldOrderView>;
  readonly narrowed: boolean;
};

/** The List view: the held submits of the filter. */
export function HeldList({ query, narrowed, ...rows }: HeldListProps): ReactNode {
  const orders = rowsOf(query);
  return (
    <div data-testid={HELD_LIST_TEST_ID}>
      {orders.length === 0 ? (
        <QueryState query={query} narrowed={narrowed} />
      ) : (
        <Busy query={query}>
          <HeldRows orders={orders} {...rows} />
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
  readonly onBlock: (view: HeldDeviceView) => void;
}

/** The By-device view: one card per device with held submits, the newest first. */
export function DeviceList({ query, narrowed, ...card }: DeviceListProps): ReactNode {
  const devices = rowsOf(query);
  return (
    <div data-testid={HELD_DEVICES_TEST_ID}>
      {devices.length === 0 ? (
        <QueryState query={query} narrowed={narrowed} />
      ) : (
        <Busy query={query}>
          <ul className="grid gap-3 lg:grid-cols-2">
            {devices.map((view) => (
              <li key={view.deviceKey}>
                <DeviceCard view={view} {...card} />
              </li>
            ))}
          </ul>
        </Busy>
      )}
    </div>
  );
}
