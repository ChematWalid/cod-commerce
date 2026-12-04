import type { SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toStoreId } from '@cod/shared';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { evaluateRules } from '../../domain/rules/evaluate';
import { ruleSubjectOf } from '../../domain/rules/subject';
import { GateSpamRules } from '../../infrastructure/gate-spam-rules';
import { TypeOrmSpamRules } from '../../infrastructure/spam-rule.repository';
import { aDraft, TENANT } from '../fakes/evaluator-world';

const STORE = toStoreId('9201');
const IN_ALGIERS = { field: 'wilaya', op: 'in_list', value: [16] };

const row = (id: string, fields: Record<string, unknown>) => ({
  id,
  name: `rule ${id}`,
  enabled: true,
  action: 'spam',
  conditions: [IN_ALGIERS],
  position: Number(id),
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
    const rules = await new GateSpamRules(storeOver(ROWS)).rulesOf(TENANT, STORE);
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
    const rules = await new GateSpamRules(storeOver(new TypeError('boom'))).rulesOf(TENANT, STORE);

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
