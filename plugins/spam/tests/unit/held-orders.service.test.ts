import {
  type HeldOrderListQuery,
  type HeldOrderRecord,
  type SavedSpamRule,
  type StoreId,
  type TenantScope,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { BuyerBans } from '../../application/buyer-bans.service';
import { HeldOrdersService, type HeldOrdersPorts, type SpamCaller } from '../../application/held-orders.service';
import type { HeldOrdersPort } from '../../application/ports/held-orders.port';
import { SpamBusinessRefusedError, SpamStoreRefusedError } from '../../domain/errors';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const S1 = toStoreId('9201');
const S2 = toStoreId('9202');
const DEVICE = '0b6f4c1e-7d1a-4c55-9a43-5f2a3c0e9b11';

const aRecord = (id: string, storeId: StoreId): HeldOrderRecord => ({
  id,
  storeId,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  expiresAt: new Date('2026-12-31T10:00:00Z'),
  draft: {
    quoteToken: 't',
    stopdesk: false,
    codes: [],
    deviceId: DEVICE,
    pageMs: 1,
    formMs: 1,
    overweightFeeShown: 0,
    orderClient: { name: 'test', phone: '+213555555555', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '1', quantity: 1 }],
  },
  total: 4500,
  reasons: [{ code: 'TEST_ORDER' }],
  device: null,
});

const RULE_ID = '7001';

/** A record held by the rule `RULE_ID`. */
const ruleRecord = (id: string, storeId: StoreId): HeldOrderRecord => ({
  ...aRecord(id, storeId),
  reasons: [{ code: 'RULE', params: { ruleId: RULE_ID } }],
});

/** The rule store of each store's rules by name, recording the stores it was asked about. */
function rulesOf(namesByStore: Readonly<Record<string, string>>, asked: string[] = []): HeldOrdersPorts['rules'] {
  return {
    list: (_scope, storeId) => {
      asked.push(storeId);
      const name = namesByStore[storeId];
      return Promise.resolve(name === undefined ? [] : [{ id: RULE_ID, name } as SavedSpamRule]);
    },
  };
}

const NAMES: HeldOrdersPorts['goods'] = {
  namesOf: (_scope, goods) =>
    Promise.resolve(({ storeId, variantId }) =>
      goods.some((asked) => asked.storeId === storeId && asked.variantId === variantId) && variantId !== '404'
        ? `${variantId} in ${storeId}`
        : null,
    ),
};

/** A held store of `records`, recording what each call was asked. */
function fakeHeld(records: HeldOrderRecord[]) {
  const calls: { list: { storeIds: readonly StoreId[]; query: HeldOrderListQuery }[]; discarded: string[] } = {
    list: [],
    discarded: [],
  };
  const port: HeldOrdersPort = {
    list: (_scope, storeIds, query) => {
      calls.list.push({ storeIds, query });
      const alive = records.filter(
        (record) => storeIds.includes(record.storeId) && !calls.discarded.includes(record.id),
      );
      const after = query.afterId === undefined ? undefined : BigInt(query.afterId);
      return Promise.resolve(
        alive
          .filter((record) => after === undefined || BigInt(record.id) < after)
          .sort((x, y) => Number(BigInt(y.id) - BigInt(x.id)))
          .slice(0, query.limit),
      );
    },
    devices: () => Promise.resolve([]),
    counts: () => Promise.resolve([]),
    discard: (_scope, storeIds, id) => {
      const record = records.find((candidate) => candidate.id === id && storeIds.includes(candidate.storeId));
      const gone = record === undefined || calls.discarded.includes(id);
      if (!gone) calls.discarded.push(id);
      return Promise.resolve(!gone);
    },
    release: () => Promise.resolve({ kind: 'not_found' }),
  };
  return { port, calls };
}

const bansThat = (created: boolean): Pick<BuyerBans, 'ban'> => ({
  ban: (_scope, target, reason) =>
    Promise.resolve({ block: { id: '1', ...target, reason, createdAt: new Date() }, created }),
});

const callerOf = (reach: Partial<SpamCaller['reach']>): SpamCaller => ({
  scope: SCOPE,
  activeStoreId: S1,
  reach: { businessStores: [S1, S2], view: [S1, S2], manage: [S1, S2], viewPhone: [], ...reach },
});

describe('held orders service', () => {
  it('masks the phone on a store without view-phone and shows it where granted', async () => {
    // Arrange
    const { port } = fakeHeld([aRecord('3', S1), aRecord('2', S2)]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });

    // Act
    const page = await service.list(callerOf({ viewPhone: [S2] }), { limit: 50 });

    // Assert
    expect(page.items.map((item) => item.customer.phone)).toEqual(['0555 •• •• 55', '+213555555555']);
    expect(page.nextAfter).toBeNull();
  });

  it('serves the order total and names the rule behind a RULE hold, only from the stores of the page', async () => {
    // Arrange
    const asked: string[] = [];
    const { port } = fakeHeld([ruleRecord('3', S1), aRecord('2', S2)]);
    const rules = rulesOf({ [S1]: 'Big quantity', [S2]: 'Another store rule' }, asked);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules, goods: NAMES });

    // Act
    const page = await service.list(callerOf({}), { limit: 50 });

    // Assert
    expect(page.items.map((item) => item.total)).toEqual([4500, 4500]);
    expect(page.items[0]?.reasons).toEqual([{ code: 'RULE', params: { ruleId: RULE_ID, ruleName: 'Big quantity' } }]);
    expect(page.items[1]?.reasons).toEqual([{ code: 'TEST_ORDER' }]);
    expect(asked).toEqual([S1]);
  });

  it('names what was ordered and what one pack of it holds, in the store of the hold', async () => {
    const contents = [
      { variantId: '31', quantity: 1 },
      { variantId: '404', quantity: 2 },
    ];
    const held = aRecord('3', S2);
    const draft = {
      ...held.draft,
      orderItems: [
        { variantId: '90', quantity: 2, contents },
        { variantId: '7', quantity: 1 },
      ],
    };
    const { port } = fakeHeld([{ ...held, draft }]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });

    const page = await service.list(callerOf({}), { limit: 50 });

    expect(page.items[0]?.items).toEqual([
      {
        ...{ variantId: '90', label: `90 in ${S2}`, quantity: 2 },
        contents: [
          { variantId: '31', label: `31 in ${S2}`, quantity: 1 },
          { variantId: '404', label: null, quantity: 2 },
        ],
      },
      { variantId: '7', label: `7 in ${S2}`, quantity: 1, contents: null },
    ]);
  });

  it('leaves a deleted rule unnamed and never reads the rules of a store the caller cannot view', async () => {
    // Arrange
    const asked: string[] = [];
    const { port } = fakeHeld([ruleRecord('3', S1), ruleRecord('2', S2)]);
    const service = new HeldOrdersService({
      held: port,
      bans: bansThat(true),
      rules: rulesOf({}, asked),
      goods: NAMES,
    });

    // Act
    const page = await service.list(callerOf({ view: [S1] }), { limit: 50 });

    // Assert
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.reasons).toEqual([{ code: 'RULE', params: { ruleId: RULE_ID } }]);
    expect(asked).toEqual([S1]);
  });

  it('refuses a store the caller does not view, and searches phones only where every store shows them', async () => {
    // Arrange
    const { port, calls } = fakeHeld([]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });
    const caller = callerOf({ view: [S1], viewPhone: [S1] });

    // Act
    const refused = service.list(caller, { limit: 50, storeId: S2 });
    await service.list(caller, { limit: 50, search: '0555' });
    await service.list(callerOf({ viewPhone: [S1] }), { limit: 50, search: '0555' });

    // Assert
    await expect(refused).rejects.toBeInstanceOf(SpamStoreRefusedError);
    expect(calls.list.map((call) => [call.storeIds, call.query.searchPhones])).toEqual([
      [[S1], true],
      [[S1, S2], false],
    ]);
  });

  it('gives the next page cursor when the page is full', async () => {
    // Arrange
    const { port } = fakeHeld([aRecord('3', S1), aRecord('2', S1), aRecord('1', S1)]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });

    // Act
    const page = await service.list(callerOf({}), { limit: 2 });

    // Assert
    expect(page.nextAfter).toBe('2');
  });

  it('discards one capped round per call, says when more remain, in managed stores only', async () => {
    // Arrange
    const many = Array.from({ length: 205 }, (_, index) => aRecord(String(1000 + index), S1));
    const { port, calls } = fakeHeld([...many, aRecord('5', S2)]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });
    const caller = callerOf({ manage: [S1] });

    // Act
    const rounds = [];
    for (let call = 0; call < 3; call += 1) rounds.push(await service.discardAll(caller, { deviceKey: DEVICE }));

    // Assert
    expect(rounds).toEqual([
      { discarded: 100, more: true },
      { discarded: 100, more: true },
      { discarded: 5, more: false },
    ]);
    expect(calls.discarded).not.toContain('5');
  });

  it('blocks and discards a device only for a caller managing every store of the business', async () => {
    // Arrange
    const { port } = fakeHeld([aRecord('2', S1), aRecord('1', S2)]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });
    const body = { deviceKey: DEVICE, reason: 'fake_orders' as const };

    // Act
    const refused = service.discardAndBlock(callerOf({ manage: [S1] }), body);
    const done = await service.discardAndBlock(callerOf({}), body);

    // Assert
    await expect(refused).rejects.toBeInstanceOf(SpamBusinessRefusedError);
    expect(done).toEqual({ discarded: 2, more: false, blocked: true });
  });

  it('says in the summary whether the caller may block devices: only when managing every store', async () => {
    // Arrange
    const { port } = fakeHeld([]);
    const service = new HeldOrdersService({ held: port, bans: bansThat(true), rules: rulesOf({}), goods: NAMES });

    // Act
    const everyStore = await service.summary(callerOf({}));
    const oneStore = await service.summary(callerOf({ manage: [S1] }));

    // Assert
    expect(everyStore.canBlock).toBe(true);
    expect(oneStore.canBlock).toBe(false);
  });
});
