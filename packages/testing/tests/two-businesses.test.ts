import type { SimpleGraphQLClient } from '@vendure/testing';
import { describe, expect, it } from 'vitest';
import { createTwoBusinesses } from '../src/two-businesses';

interface ServerAnswers {
  readonly businessIds: readonly string[];
  readonly storeIds: readonly string[];
  readonly channelTokens: readonly string[];
}

const SEPARATE: ServerAnswers = {
  businessIds: ['1', '2'],
  storeIds: ['11', '12', '21', '22'],
  channelTokens: ['a1', 'a2', 'b1', 'b2'],
};

function clientAnswering({ businessIds, storeIds, channelTokens }: ServerAnswers): SimpleGraphQLClient {
  const [business, id, token] = [businessIds, storeIds, channelTokens].map((values) => values.values());
  const store = () => ({ id: id?.next().value, channelToken: token?.next().value, subdomain: 'store' });
  const answers: (() => object)[] = [
    () => ({}),
    () => ({ provisionBusiness: { business: { id: business?.next().value }, store: store() } }),
    () => ({ createStore: store() }),
    () => ({ provisionBusiness: { business: { id: business?.next().value }, store: store() } }),
    () => ({ createStore: store() }),
  ];
  return {
    setChannelToken: () => undefined,
    asSuperAdmin: () => Promise.resolve(),
    asUserWithCredentials: () => Promise.resolve(),
    query: () => Promise.resolve(answers.shift()?.()),
  } as unknown as SimpleGraphQLClient;
}

describe('createTwoBusinesses', () => {
  it('answers two businesses that share nothing', async () => {
    const { a, b } = await createTwoBusinesses(clientAnswering(SEPARATE));

    expect([a.businessId, b.businessId]).toEqual(['1', '2']);
    expect([...a.stores, ...b.stores].map((store) => store.id)).toEqual(SEPARATE.storeIds);
  });

  it.each([
    ['business', { ...SEPARATE, businessIds: ['1', '1'] }, 'business 1'],
    ['store', { ...SEPARATE, storeIds: ['11', '12', '21', '11'] }, 'store 11'],
    ['channel token', { ...SEPARATE, channelTokens: ['a1', 'a2', 'a2', 'b2'] }, 'channel token a2'],
  ])(
    'throws when both have the same %s, since an isolation test would then prove nothing',
    async (_what, answers, named) => {
      await expect(createTwoBusinesses(clientAnswering(answers))).rejects.toThrow(named);
    },
  );
});
