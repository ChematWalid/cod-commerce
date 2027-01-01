import { keepPreviousData, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { isStoreChosen, nextStoreAction, sessionHealthOf, settledStoresOf } from '../dashboard/model/store-session';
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

describe('sessionHealthOf', () => {
  const answered = { isPlaceholderData: false, isError: false, isSuccess: true };
  const HEALTHY = { needsRefresh: false, isHealthy: true };

  it.each([
    ['the session holds no listed store', [store('3')], [], { needsRefresh: true, isHealthy: false }],
    ['the session holds one of them', [store('2'), store('3')], [store('2')], HEALTHY],
    ['there is no store at all', [], [], HEALTHY],
    ['the channels of the session are not known yet', [store('2')], undefined, HEALTHY],
  ] as const)('when %s', (_when, stores, held, expected) => {
    expect(sessionHealthOf({ ...answered, data: { stores }, held })).toEqual(expected);
  });

  it('asks for a refresh when the list cannot be read', () => {
    const failed = { ...answered, isError: true, isSuccess: false, data: undefined, held: undefined };

    expect(sessionHealthOf(failed)).toEqual({ needsRefresh: true, isHealthy: false });
  });

  it('decides nothing on the list of the store before', () => {
    const before = { ...answered, isPlaceholderData: true, data: { stores: [store('3')] }, held: [] };

    expect(sessionHealthOf(before)).toEqual({ needsRefresh: false, isHealthy: false });
  });
});

describe('isStoreChosen', () => {
  const answered = { isPlaceholderData: false, isError: false, hasNoChannel: false };

  it.each([
    ['the active store is one the merchant can use', { activeChannelId: '2', data: { stores: [store('2')] } }, true],
    ['the active store is archived or lost', { activeChannelId: '9', data: { stores: [store('2')] } }, false],
    ['no store is active yet', { activeChannelId: undefined, data: { stores: [store('2')] } }, false],
    ['the list has not answered', { activeChannelId: '2', data: undefined }, false],
    ['the merchant has no store to move to', { activeChannelId: '9', data: { stores: [] } }, true],
  ] as const)('answers for a read when %s', (_when, choice, expected) => {
    expect(isStoreChosen({ ...answered, ...choice })).toBe(expected);
  });

  it('waits while the list is the one of the store before', () => {
    const data = { stores: [store('2')] };

    expect(isStoreChosen({ ...answered, activeChannelId: '2', data, isPlaceholderData: true })).toBe(false);
  });

  it('lets the read answer when the active channel could not be read', () => {
    expect(isStoreChosen({ ...answered, activeChannelId: undefined, data: undefined, hasNoChannel: true })).toBe(true);
  });

  it('lets the read report the error when the list cannot be read', () => {
    expect(isStoreChosen({ ...answered, activeChannelId: '2', data: undefined, isError: true })).toBe(true);
  });
});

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
