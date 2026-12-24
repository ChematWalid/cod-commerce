import {
  settledStoresOf,
  type SwitchableStoreView,
  useSettledActiveChannel,
  useSwitchableStores,
} from '@cod/plugin-merchant-shell/shell-api';
import { useEffect, useState } from 'react';

export interface StoreChoice {
  /** Every store the caller can switch to; the server refuses one where they may not create orders. */
  readonly stores: readonly SwitchableStoreView[];
  /** The chosen store's id, set once the stores are known; the active store at first. */
  readonly storeId: string | undefined;
  readonly choose: (storeId: string) => void;
  /** True once the stores answered, so an empty list means none. */
  readonly loaded: boolean;
}

/** Which store a new order goes to: the active one until the agent picks another. */
export function useStoreChoice(): StoreChoice {
  const { activeChannelId } = useSettledActiveChannel();
  const query = useSwitchableStores(activeChannelId);
  const stores = query.data?.stores;
  const settled = settledStoresOf(query);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const fallback = settled?.find((store) => store.channelId === activeChannelId) ?? settled?.[0];
  useEffect(() => {
    // Fixed once known, so a store switched elsewhere never moves a form that already holds lines.
    if (chosen === undefined && fallback !== undefined) setChosen(fallback.id);
  }, [chosen, fallback]);
  return { stores: stores ?? [], storeId: chosen, choose: setChosen, loaded: stores !== undefined };
}
