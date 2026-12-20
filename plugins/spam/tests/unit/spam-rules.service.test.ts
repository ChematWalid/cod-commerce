import {
  SPAM_RULE_LIMITS,
  type SpamRuleDraft,
  type SpamRuleView,
  type StoreId,
  type TenantScope,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { SpamCaller } from '../../application/held-orders.service';
import type { SpamRuleStore } from '../../application/ports/spam-rules.port';
import { SpamRulesService } from '../../application/spam-rules.service';
import {
  SpamRuleListsTooLargeError,
  SpamRuleNotFoundError,
  SpamRuleOrderError,
  SpamRulesFullError,
  SpamStoreRefusedError,
} from '../../domain/errors';

const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
const S1 = toStoreId('9201');
const S2 = toStoreId('9202');
const DRAFT: SpamRuleDraft = {
  name: 'Big orders in Algiers',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 5 }],
};

/** In-memory rules of two stores; `locks` records every store lock taken, `inTx` whether a transaction was open. */
function memoryRules() {
  type Row = SpamRuleDraft & { id: string; position: number; storeId: StoreId };
  const rows: Row[] = [];
  const state = { locks: [] as StoreId[], inTx: false, next: 1 };
  const ofStore = (storeId: StoreId) =>
    rows.filter((row) => row.storeId === storeId).sort((left, right) => left.position - right.position);
  const viewOf = ({ id, name, enabled, action, conditions, position }: Row): SpamRuleView => ({
    id,
    name,
    enabled,
    action,
    conditions,
    position,
  });
  const store: SpamRuleStore = {
    list: (_scope, storeId) => Promise.resolve(ofStore(storeId).map(viewOf)),
    stamp: (_scope, storeId) => Promise.resolve(JSON.stringify(ofStore(storeId))),
    insert: (_scope, storeId, draft, position) => {
      const row = { ...draft, id: String(state.next++), position, storeId };
      rows.push(row);
      return Promise.resolve(viewOf(row));
    },
    update: (_scope, storeId, id, draft) => {
      const row = rows.find((candidate) => candidate.id === id && candidate.storeId === storeId);
      if (row === undefined) return Promise.resolve(null);
      Object.assign(row, draft);
      return Promise.resolve(viewOf(row));
    },
    delete: (_scope, storeId, id) => {
      const index = rows.findIndex((candidate) => candidate.id === id && candidate.storeId === storeId);
      if (index >= 0) rows.splice(index, 1);
      return Promise.resolve(index >= 0);
    },
    setPositions: (_scope, storeId, ids) => {
      ids.forEach((id, position) => {
        const row = rows.find((candidate) => candidate.id === id && candidate.storeId === storeId);
        if (row !== undefined) row.position = position;
      });
      return Promise.resolve();
    },
  };
  return { store, state };
}

const callerOf = (reach: Partial<SpamCaller['reach']> = {}): SpamCaller => ({
  scope: SCOPE,
  activeStoreId: S1,
  reach: { businessStores: [S1, S2], view: [S1, S2], manage: [S1, S2], viewPhone: [S1, S2], ...reach },
});

function serviceOf() {
  const { store, state } = memoryRules();
  const service = new SpamRulesService({
    rules: store,
    lock: {
      lockStore: (_tx, storeId) => {
        if (!state.inTx) return Promise.reject(new Error('lock outside a transaction'));
        state.locks.push(storeId);
        return Promise.resolve();
      },
    },
    transactions: {
      run: async (scope, work) => {
        state.inTx = true;
        try {
          return await work(scope);
        } finally {
          state.inTx = false;
        }
      },
    },
  });
  return { service, state };
}

const namesOf = (views: readonly SpamRuleView[]) => views.map((view) => view.name);

describe('spam rules service (D4600)', () => {
  it('adds a rule at the end of the active store, under the store lock, and lists it there only', async () => {
    // Arrange
    const { service, state } = serviceOf();

    // Act
    const first = await service.create(callerOf(), undefined, DRAFT);
    const second = await service.create(callerOf(), undefined, { ...DRAFT, name: 'Second' });
    const listed = await service.list(callerOf(), undefined);
    const other = await service.list(callerOf(), S2);

    // Assert
    expect([first.position, second.position]).toEqual([0, 1]);
    expect(namesOf(listed)).toEqual(['Big orders in Algiers', 'Second']);
    expect(other).toEqual([]);
    expect(state.locks).toEqual([S1, S1]);
  });

  it(`refuses the ${String(SPAM_RULE_LIMITS.maxRules + 1)}th rule of a store, not another store's first`, async () => {
    // Arrange
    const { service } = serviceOf();
    for (let index = 0; index < SPAM_RULE_LIMITS.maxRules; index += 1) await service.create(callerOf(), S1, DRAFT);

    // Act
    const full = service.create(callerOf(), S1, DRAFT);
    const elsewhere = await service.create(callerOf(), S2, DRAFT);

    // Assert
    await expect(full).rejects.toBeInstanceOf(SpamRulesFullError);
    expect(elsewhere.position).toBe(0);
  });

  it('places a new rule after the last one when an earlier one was deleted', async () => {
    // Arrange
    const { service } = serviceOf();
    const first = await service.create(callerOf(), S1, DRAFT);
    await service.create(callerOf(), S1, { ...DRAFT, name: 'Second' });
    await service.remove(callerOf(), S1, first.id);

    // Act
    const third = await service.create(callerOf(), S1, { ...DRAFT, name: 'Third' });

    // Assert
    expect(third.position).toBe(2);
    expect(namesOf(await service.list(callerOf(), S1))).toEqual(['Second', 'Third']);
  });

  it("reads another store's rule as unknown on update and delete", async () => {
    // Arrange
    const { service } = serviceOf();
    const inS2 = await service.create(callerOf(), S2, DRAFT);

    // Act
    const updated = service.update(callerOf(), S1, inS2.id, { ...DRAFT, name: 'Taken' });
    const removed = service.remove(callerOf(), S1, inS2.id);

    // Assert
    await expect(updated).rejects.toBeInstanceOf(SpamRuleNotFoundError);
    await expect(removed).rejects.toBeInstanceOf(SpamRuleNotFoundError);
    expect(namesOf(await service.list(callerOf(), S2))).toEqual(['Big orders in Algiers']);
  });

  it('replaces a rule draft and keeps its place', async () => {
    // Arrange
    const { service } = serviceOf();
    await service.create(callerOf(), S1, DRAFT);
    const second = await service.create(callerOf(), S1, DRAFT);

    // Act
    const updated = await service.update(callerOf(), S1, second.id, { ...DRAFT, enabled: false, action: 'flag' });

    // Assert
    expect(updated).toMatchObject({ id: second.id, position: 1, enabled: false, action: 'flag' });
  });

  it('reorders the store under its lock and answers the new order', async () => {
    // Arrange
    const { service, state } = serviceOf();
    const ids = [];
    for (const name of ['One', 'Two', 'Three']) ids.push((await service.create(callerOf(), S1, { ...DRAFT, name })).id);
    state.locks.length = 0;

    // Act
    const reordered = await service.reorder(callerOf(), S1, [ids[2] ?? '', ids[0] ?? '', ids[1] ?? '']);

    // Assert
    expect(namesOf(reordered)).toEqual(['Three', 'One', 'Two']);
    expect(reordered.map((view) => view.position)).toEqual([0, 1, 2]);
    expect(state.locks).toEqual([S1]);
  });

  it("refuses an order naming another store's rule as unknown, and a partial or repeated order as invalid", async () => {
    // Arrange
    const { service } = serviceOf();
    const one = (await service.create(callerOf(), S1, DRAFT)).id;
    const two = (await service.create(callerOf(), S1, DRAFT)).id;
    const foreign = (await service.create(callerOf(), S2, DRAFT)).id;

    // Act
    const attempts = [[one, foreign], [one], [one, one], [one, two, two]].map((ids) =>
      service.reorder(callerOf(), S1, ids),
    );

    // Assert
    await expect(attempts[0]).rejects.toBeInstanceOf(SpamRuleNotFoundError);
    for (const attempt of attempts.slice(1)) await expect(attempt).rejects.toBeInstanceOf(SpamRuleOrderError);
  });

  it('needs view on the store to list and manage on it to write', async () => {
    // Arrange
    const { service } = serviceOf();
    const viewer = callerOf({ view: [S1], manage: [] });

    // Act
    const listed = await service.list(viewer, S1);
    const writes = [
      service.list(viewer, S2),
      service.create(viewer, S1, DRAFT),
      service.update(viewer, S1, '1', DRAFT),
      service.remove(viewer, S1, '1'),
      service.reorder(viewer, S1, []),
    ];

    // Assert
    expect(listed).toEqual([]);
    for (const write of writes) await expect(write).rejects.toBeInstanceOf(SpamStoreRefusedError);
  });

  it('masks buyer-data values to a caller without view-phone on the store and refuses its writes on them (D4614)', async () => {
    // Arrange
    const { service } = serviceOf();
    const phoneRule = { ...DRAFT, conditions: [{ field: 'phone', op: 'in_list', value: ['+213555123411'] }] };
    const { id } = await service.create(callerOf(), S1, phoneRule);
    const masked = callerOf({ viewPhone: [S2] });

    // Act
    const listed = await service.list(masked, S1);
    const reordered = await service.reorder(masked, S1, [id]);
    const full = await service.list(callerOf(), S1);
    const added = service.create(masked, S1, phoneRule);
    const replaced = service.update(masked, S1, id, phoneRule);
    const plain = await service.update(masked, S1, id, DRAFT);

    // Assert
    await expect(added).rejects.toBeInstanceOf(SpamStoreRefusedError);
    await expect(replaced).rejects.toBeInstanceOf(SpamStoreRefusedError);
    expect(plain.conditions).toEqual(DRAFT.conditions);
    expect(listed[0]?.conditions).toEqual([{ field: 'phone', op: 'in_list', value: ['0555 •• •• 11'] }]);
    expect(reordered[0]?.conditions).toEqual(listed[0]?.conditions);
    expect(full[0]?.conditions).toEqual(phoneRule.conditions);
  });

  it("refuses a write that takes the store's lists past maxListCharsBusiness, counting its other rules only", async () => {
    // Arrange
    const { service, state } = serviceOf();
    const third = SPAM_RULE_LIMITS.maxListCharsBusiness / 3;
    const listed = (chars: number): SpamRuleDraft => ({
      ...DRAFT,
      conditions: [{ field: 'name', op: 'contains', value: ['x'.repeat(chars)] }],
    });
    const first = await service.create(callerOf(), S1, listed(third));
    await service.create(callerOf(), S1, listed(third));
    await service.create(callerOf(), S1, listed(third));
    const elsewhere = await service.create(callerOf(), S2, listed(third));
    state.locks.length = 0;

    // Act
    const added = service.create(callerOf(), S1, listed(1));
    const kept = await service.update(callerOf(), S1, first.id, { ...listed(third), name: 'Same size' });
    const grown = service.update(callerOf(), S1, first.id, listed(third + 1));

    // Assert
    await expect(added).rejects.toBeInstanceOf(SpamRuleListsTooLargeError);
    await expect(grown).rejects.toBeInstanceOf(SpamRuleListsTooLargeError);
    expect(kept.name).toBe('Same size');
    expect(elsewhere.position).toBe(0);
    expect(state.locks).toEqual([S1, S1, S1]);
  });
});
