import { keepPreviousData, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { nextStoreAction, settledStoresOf } from '../dashboard/model/store-session';
import type { SwitchableStoreView } from '../dashboard/model/types';

const store = (channelId: string, language = 'ar'): SwitchableStoreView => ({
  id: `store-${channelId}`,
  businessId: 'business-1',
  channelId,
  name: `Store ${channelId}`,
  subdomain: `store-${channelId}`,
  language,
});

describe('nextStoreAction', () => {
  it('moves to the first store when the active channel is outside the list', () => {
    const stores = [store('2'), store('3')];

    expect(nextStoreAction({ activeChannelId: '9', stores, contentLanguage: 'ar' })).toEqual({ switchTo: '2' });
  });

  it('does nothing with an empty list', () => {
    expect(nextStoreAction({ activeChannelId: '9', stores: [], contentLanguage: 'ar' })).toEqual({});
  });

  it('moves the content language to the language of the active store when the store does not offer it', () => {
    const stores = [store('2', 'fr')];

    expect(nextStoreAction({ activeChannelId: '2', stores, contentLanguage: 'ar' })).toEqual({
      contentLanguage: 'fr',
    });
  });

  it('leaves the content language alone when the store offers it', () => {
    const stores = [store('2', 'fr')];

    expect(nextStoreAction({ activeChannelId: '2', stores, contentLanguage: 'fr' })).toEqual({});
  });
});

type StoreList = { readonly stores: readonly SwitchableStoreView[] };

/**
 * The stores query as the dashboard runs it: keyed by the active channel, keeping the previous key's list while the
 * next one is on its way. Every answer waits until the test sends it.
 */
function delayedStoreList(firstChannelId: string) {
  const client = new QueryClient({ defaultOptions: { queries: { placeholderData: keepPreviousData, retry: false } } });
  const pending: ((list: StoreList) => void)[] = [];
  const optionsFor = (channelId: string) =>
    client.defaultQueryOptions<StoreList>({
      queryKey: ['stores', channelId],
      queryFn: () => new Promise<StoreList>((resolve) => pending.push(resolve)),
    });
  const observer = new QueryObserver(client, optionsFor(firstChannelId));
  observer.subscribe(() => undefined);
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    keyBy: (channelId: string) => {
      observer.setOptions(optionsFor(channelId));
    },
    /** Answers every request still waiting. */
    answer: async (...stores: SwitchableStoreView[]) => {
      pending.splice(0).forEach((resolve) => {
        resolve({ stores });
      });
      await flush();
    },
    refetch: async () => {
      void client.invalidateQueries();
      await flush();
    },
    /** What the store session does with the list it holds now. */
    action: (activeChannelId: string) => {
      const stores = settledStoresOf(observer.getCurrentResult());
      return stores === undefined ? {} : nextStoreAction({ activeChannelId, stores, contentLanguage: 'ar' });
    },
  };
}

describe('the store rules while the list is on its way', () => {
  it('stays on a new store that the previous list does not hold yet', async () => {
    const list = delayedStoreList('2');
    await list.answer(store('2'));

    list.keyBy('3');

    expect(list.action('3')).toEqual({});
    await list.answer(store('2'), store('3'));
    expect(list.action('3')).toEqual({});
  });

  it('keeps the store picked from the menu', async () => {
    const list = delayedStoreList('2');
    await list.answer(store('2'), store('3'));

    list.keyBy('3');

    expect(list.action('3')).toEqual({});
    await list.answer(store('2'), store('3'));
    expect(list.action('3')).toEqual({});
  });

  it('moves off a removed store once the refetched list answers', async () => {
    const list = delayedStoreList('2');
    await list.answer(store('2'), store('3'));

    await list.refetch();
    await list.answer(store('3'));

    expect(list.action('2')).toEqual({ switchTo: '3' });
  });

  it('moves to a usable store after lost access, only once the answer for the new channel arrives', async () => {
    const list = delayedStoreList('2');
    await list.answer(store('2'), store('3'));

    list.keyBy('9');

    expect(list.action('9')).toEqual({});
    await list.answer(store('3'));
    expect(list.action('9')).toEqual({ switchTo: '3' });
  });
});
