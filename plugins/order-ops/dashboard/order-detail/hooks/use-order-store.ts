import {
  settledStoresOf,
  type StoreScope,
  type SwitchableStoreView,
  useSettledActiveChannel,
  useStoreScope,
  useSwitchableStores,
} from '@cod/plugin-merchant-shell/shell-api';
import { useEffect, useRef } from 'react';

/** Where the session is relative to the order's store. */
export type OrderStoreState = 'loading' | 'switching' | 'ready' | 'unknown-store';

export interface OrderStore {
  readonly state: OrderStoreState;
  /** Set once requests go to the order's store, so a read or write never lands in another one. */
  readonly scope: StoreScope | null;
  readonly store: SwitchableStoreView | undefined;
}

/**
 * Moves the session to the store of an order and says when it is there: `@requirePermission` checks the active
 * channel only (napkin), so the page reads and writes only once the order's store is the active one. One switch per
 * target store, as the shell's own leaf gate does.
 */
export function useOrderStore(storeId: string | undefined): OrderStore {
  const { activeChannelId, setActiveChannel } = useSettledActiveChannel();
  const stores = settledStoresOf(useSwitchableStores(activeChannelId));
  const store = storeId === undefined ? undefined : stores?.find((candidate) => candidate.id === storeId);
  const requested = useRef<string | undefined>(undefined);
  const target = store !== undefined && store.channelId !== activeChannelId ? store.channelId : undefined;
  useEffect(() => {
    if (target === undefined) {
      requested.current = undefined;
      return;
    }
    if (requested.current === target) return;
    requested.current = target;
    setActiveChannel(target);
  }, [target, setActiveChannel]);
  const onStore = store !== undefined && store.channelId === activeChannelId;
  const scope = useStoreScope(onStore ? store : undefined);
  return { state: stateOf({ storeId, stores, store, onStore, scope }), scope, store };
}

interface StateInput {
  readonly storeId: string | undefined;
  readonly stores: readonly SwitchableStoreView[] | undefined;
  readonly store: SwitchableStoreView | undefined;
  readonly onStore: boolean;
  readonly scope: StoreScope | null;
}

function stateOf({ storeId, stores, store, onStore, scope }: StateInput): OrderStoreState {
  if (storeId === undefined || stores === undefined) return 'loading';
  if (store === undefined) return 'unknown-store';
  return onStore && scope !== null ? 'ready' : 'switching';
}
