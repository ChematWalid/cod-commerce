import {
  type AssignmentRuleDraft,
  DISTRIBUTION_LIMITS,
  type SavedAssignmentRule,
  type TenantScope,
  toBusinessId,
  toSnowflake,
} from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { RulesService } from '../../application/rules.service';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import type { DistributionActivity } from '../../domain/ports/distribution-activity.port';
import type { RuleStore } from '../../domain/ports/rule-store.port';
import { member } from './member-fixture';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };
const STORES = ['10', '11'];
const draft = (overrides: Partial<AssignmentRuleDraft> = {}): AssignmentRuleDraft => ({
  name: 'Algiers',
  enabled: true,
  conditions: { wilayaCodes: ['16'] },
  targetIds: [toSnowflake('7')],
  ...overrides,
});

/** An in-memory rule store with the repository's semantics: positions as given, unknown ids find nothing. */
class InMemoryRules implements RuleStore {
  rows: SavedAssignmentRule[] = [];
  private next = 100;
  private saves = 0;

  private now(): string {
    this.saves += 1;
    return new Date(this.saves).toISOString();
  }

  list(): Promise<readonly SavedAssignmentRule[]> {
    return Promise.resolve(this.rows.toSorted((a, b) => a.position - b.position));
  }

  insert(_scope: TenantScope, value: AssignmentRuleDraft, position: number): Promise<SavedAssignmentRule> {
    this.next += 1;
    const view = { ...value, id: String(this.next), position, updatedAt: this.now() };
    this.rows.push(view);
    return Promise.resolve(view);
  }

  update(_scope: TenantScope, id: string, change: Partial<AssignmentRuleDraft>): Promise<SavedAssignmentRule | null> {
    const row = this.rows.find((candidate) => candidate.id === id);
    if (row === undefined) return Promise.resolve(null);
    const view = { ...row, ...change, updatedAt: this.now() };
    this.rows = this.rows.map((candidate) => (candidate.id === id ? view : candidate));
    return Promise.resolve(view);
  }

  delete(_scope: TenantScope, id: string): Promise<boolean> {
    const before = this.rows.length;
    this.rows = this.rows.filter((row) => row.id !== id);
    return Promise.resolve(this.rows.length < before);
  }

  renumber(_scope: TenantScope, ids: readonly string[]): Promise<void> {
    this.rows = this.rows.map((row) => ({ ...row, position: ids.indexOf(row.id) }));
    return Promise.resolve();
  }
}

describe('RulesService', () => {
  let rules: InMemoryRules;
  let activity: DistributionActivity[];
  let locks: number;
  let service: RulesService;

  beforeEach(() => {
    rules = new InMemoryRules();
    activity = [];
    locks = 0;
    service = new RulesService({
      rules,
      lock: {
        lockBusiness: () => {
          locks += 1;
          return Promise.resolve();
        },
      },
      members: { list: () => Promise.resolve([member('7'), member('8', { active: false })]) },
      activity: {
        record: (_scope, row) => {
          activity.push(row);
          return Promise.resolve();
        },
      },
    });
  });

  it('adds a rule last under the business lock and records its name', async () => {
    // Arrange
    await service.create(SCOPE, draft({ name: 'first' }), STORES);

    // Act
    const view = await service.create(SCOPE, draft({ name: 'second' }), STORES);

    // Assert
    expect(view.position).toBe(1);
    expect(locks).toBe(2);
    expect(activity.at(-1)).toMatchObject({ action: 'orders.assignment-rule.created', diff: { name: 'second' } });
  });

  it('refuses a rule past the cap', async () => {
    // Arrange
    for (let index = 0; index < DISTRIBUTION_LIMITS.rules; index += 1) await service.create(SCOPE, draft(), STORES);

    // Act and assert
    await expect(service.create(SCOPE, draft(), STORES)).rejects.toMatchObject({ code: C.RULE_LIMIT });
  });

  it('refuses an inactive or unknown target and a store outside the business', async () => {
    // Act and assert
    await expect(service.create(SCOPE, draft({ targetIds: [toSnowflake('8')] }), STORES)).rejects.toMatchObject({
      code: C.TARGET_UNKNOWN,
    });
    await expect(service.create(SCOPE, draft({ targetIds: [toSnowflake('99')] }), STORES)).rejects.toMatchObject({
      code: C.TARGET_UNKNOWN,
    });
    await expect(
      service.create(SCOPE, draft({ conditions: { storeIds: [toSnowflake('12')] } }), STORES),
    ).rejects.toMatchObject({ code: C.STORE_UNKNOWN });
    expect(rules.rows).toEqual([]);
  });

  it('answers not found for an unknown rule before checking its targets', async () => {
    // Act and assert
    await expect(
      service.update(SCOPE, '555', { ...draft({ targetIds: [toSnowflake('99')] }), expectedUpdatedAt: '' }, STORES),
    ).rejects.toMatchObject({
      code: C.RULE_NOT_FOUND,
    });
    await expect(service.delete(SCOPE, '555')).rejects.toMatchObject({ code: C.RULE_NOT_FOUND });
  });

  it('keeps the edit of one manager when the other, whose page is older, turns the rule off', async () => {
    const shown = await service.create(SCOPE, draft(), STORES);
    const edited = draft({ name: 'Algiers and Oran', conditions: { wilayaCodes: ['16', '31'] } });
    await service.update(SCOPE, shown.id, { ...edited, expectedUpdatedAt: shown.updatedAt }, STORES);

    const off = await service.setEnabled(SCOPE, shown.id, false, STORES);

    expect(off).toMatchObject({ ...edited, enabled: false });
    expect(locks).toBe(3);
  });

  it('refuses a full save of a version somebody changed meanwhile, and keeps theirs', async () => {
    const shown = await service.create(SCOPE, draft(), STORES);
    await service.setEnabled(SCOPE, shown.id, false, STORES);

    const late = service.update(
      SCOPE,
      shown.id,
      { ...draft({ name: 'Late' }), expectedUpdatedAt: shown.updatedAt },
      STORES,
    );

    await expect(late).rejects.toMatchObject({ code: C.OUTDATED });
    expect(rules.rows).toMatchObject([{ name: 'Algiers', enabled: false }]);
  });

  it('turns a rule on only while its members still work here, and off always', async () => {
    const shown = await service.create(SCOPE, draft({ enabled: false }), STORES);
    rules.rows = [{ ...shown, targetIds: [toSnowflake('8')] }];

    await expect(service.setEnabled(SCOPE, shown.id, true, STORES)).rejects.toMatchObject({ code: C.TARGET_UNKNOWN });
    expect(await service.setEnabled(SCOPE, shown.id, false, STORES)).toMatchObject({ enabled: false });
  });

  it('closes the gap a deleted rule leaves', async () => {
    // Arrange
    const [first, second, third] = [
      await service.create(SCOPE, draft({ name: 'a' }), STORES),
      await service.create(SCOPE, draft({ name: 'b' }), STORES),
      await service.create(SCOPE, draft({ name: 'c' }), STORES),
    ];

    // Act
    await service.delete(SCOPE, second.id);

    // Assert
    expect((await service.list(SCOPE)).map(({ id, position }) => [id, position])).toEqual([
      [first.id, 0],
      [third.id, 1],
    ]);
  });

  it('reorders only by the exact set of rule ids', async () => {
    // Arrange
    const first = await service.create(SCOPE, draft({ name: 'a' }), STORES);
    const second = await service.create(SCOPE, draft({ name: 'b' }), STORES);

    // Act
    const reordered = await service.reorder(SCOPE, [second.id, first.id]);

    // Assert
    expect(reordered.map(({ id }) => id)).toEqual([second.id, first.id]);
    expect(activity.at(-1)).toMatchObject({ entityId: '1', diff: { ruleIds: [second.id, first.id] } });
    await expect(service.reorder(SCOPE, [first.id])).rejects.toMatchObject({ code: C.RULE_ORDER_MISMATCH });
    await expect(service.reorder(SCOPE, [first.id, '555'])).rejects.toMatchObject({ code: C.RULE_ORDER_MISMATCH });
  });
});
