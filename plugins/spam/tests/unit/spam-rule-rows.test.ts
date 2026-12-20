import type { SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { type SpamRuleView, type StoreId, type TenantScope, toBusinessId, toStoreId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SpamRuleStore } from '../../application/ports/spam-rules.port';
import { evaluateRules } from '../../domain/rules/evaluate';
import { ruleSubjectOf } from '../../domain/rules/subject';
import { GateSpamRules } from '../../infrastructure/gate-spam-rules';
import { TypeOrmSpamRules } from '../../infrastructure/spam-rule.repository';
import { aDraft, TENANT } from '../fakes/evaluator-world';
import { recordingSignals } from '../fakes/recording-signals';

const STORE = toStoreId('9201');
const IN_ALGIERS = { field: 'wilaya', op: 'in_list', value: [16] };

const row = (id: string, fields: Record<string, unknown>) => ({
  id,
  name: `rule ${id}`,
  enabled: true,
  action: 'spam',
  conditions: [IN_ALGIERS],
  position: Number(id),
  updatedAt: new Date('2026-12-01T00:00:00Z'),
  storeId: STORE,
  businessId: TENANT.businessId,
  ...fields,
});

/** A stored row each way it can fail to read back, around one valid To Spam rule on wilaya 16. */
const ROWS = [
  row('1', { conditions: [{ ...IN_ALGIERS, extra: true }] }),
  row('2', { action: 'hold' }),
  row('3', { conditions: [{ field: 'phone', op: 'starts_with', value: [''] }] }),
  row('4', { conditions: [{ field: 'quantity', op: 'gte', value: 0 }] }),
  row('5', {}),
];

const storeOver = (rows: readonly unknown[] | Error) => {
  const find = () => (rows instanceof Error ? Promise.reject(rows) : Promise.resolve(rows));
  const factory = { for: () => ({ find }) } as unknown as TenantRepositoryFactory;
  return new TypeOrmSpamRules(factory, { next: () => '1' } as unknown as SnowflakeIdGeneratorPort);
};

describe('stored rules that no longer read back (D4610)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('lists an unreadable row as invalid, off and without conditions, so the merchant can see and delete it', async () => {
    // Act
    const views = await storeOver(ROWS).list(TENANT, STORE);

    // Assert
    expect(views.map(({ id, invalid }) => [id, invalid === true])).toEqual([
      ['1', true],
      ['2', true],
      ['3', true],
      ['4', true],
      ['5', false],
    ]);
    expect(views[0]).toMatchObject({ enabled: false, conditions: [], name: 'rule 1' });
  });

  it('skips the unreadable rows at the gate with a log naming them, and the valid To Spam rule still holds', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const rules = await new GateSpamRules(storeOver(ROWS), recordingSignals().signals).rulesOf(TENANT, STORE);
    const verdict = evaluateRules(rules ?? [], ruleSubjectOf(aDraft(), null));

    // Assert
    expect(rules?.map(({ id }) => id)).toEqual(['5']);
    expect(verdict.decided).toEqual({ action: 'spam', ruleId: '5' });
    const logged = warn.mock.calls.map(([message]) => JSON.parse(message) as unknown);
    expect(logged).toContainEqual({
      event: 'spam.rules.invalid_row',
      ruleId: '2',
      storeId: STORE,
      businessId: TENANT.businessId,
    });
    expect(logged).toHaveLength(4);
  });

  it('names the business when the rules cannot be read at all', async () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    const rules = await new GateSpamRules(storeOver(new TypeError('boom')), recordingSignals().signals).rulesOf(
      TENANT,
      STORE,
    );

    // Assert
    expect(rules).toBeNull();
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      event: 'spam.rules.unavailable',
      storeId: STORE,
      businessId: TENANT.businessId,
      errorClass: 'TypeError',
    });
  });
});

describe("the gate's rule cache (D4615)", () => {
  const OTHER_STORE = toStoreId('9202');
  const OTHER_BUSINESS: TenantScope = { businessId: toBusinessId('9102') };

  /** Rules by business and store; every stamp is the same, so only the cache key can keep stores apart. */
  function storedRules() {
    const byKey = new Map<string, SpamRuleView[]>();
    const keyOf = (scope: TenantScope, storeId: StoreId) => `${scope.businessId}:${storeId}`;
    const counts = { lists: 0, version: 0 };
    const rule = (id: string, name: string): SpamRuleView => ({
      id,
      name,
      enabled: true,
      action: 'spam',
      conditions: [IN_ALGIERS],
      position: 0,
    });
    const store = {
      list: (scope: TenantScope, storeId: StoreId) => {
        counts.lists += 1;
        return Promise.resolve(byKey.get(keyOf(scope, storeId)) ?? []);
      },
      stamp: () => Promise.resolve(String(counts.version)),
    } as unknown as SpamRuleStore;
    const save = (scope: TenantScope, storeId: StoreId, id: string, name: string) => {
      byKey.set(keyOf(scope, storeId), [rule(id, name)]);
      counts.version += 1;
    };
    return { store, save, counts };
  }

  it('reads and checks the rules once while they are unchanged, and again on the next submit after a change', async () => {
    // Arrange
    const { store, save, counts } = storedRules();
    save(TENANT, STORE, '1', 'before');
    const gate = new GateSpamRules(store, recordingSignals().signals);

    // Act
    const first = await gate.rulesOf(TENANT, STORE);
    const second = await gate.rulesOf(TENANT, STORE);
    const listsBeforeChange = counts.lists;
    save(TENANT, STORE, '1', 'after');
    const changed = await gate.rulesOf(TENANT, STORE);

    // Assert
    expect(first?.map(({ name }) => name)).toEqual(['before']);
    expect(second).toBe(first);
    expect(listsBeforeChange).toBe(1);
    expect(changed?.map(({ name }) => name)).toEqual(['after']);
  });

  it("never serves one store's or business's rules for another, even with the same stamp", async () => {
    // Arrange
    const { store, save } = storedRules();
    save(TENANT, STORE, '1', 'store A1');
    save(TENANT, OTHER_STORE, '2', 'store A2');
    save(OTHER_BUSINESS, STORE, '3', 'business B');
    const gate = new GateSpamRules(store, recordingSignals().signals);

    // Act
    await gate.rulesOf(TENANT, STORE);
    const otherStore = await gate.rulesOf(TENANT, OTHER_STORE);
    const otherBusiness = await gate.rulesOf(OTHER_BUSINESS, STORE);

    // Assert
    expect(otherStore?.map(({ name }) => name)).toEqual(['store A2']);
    expect(otherBusiness?.map(({ name }) => name)).toEqual(['business B']);
  });
});
