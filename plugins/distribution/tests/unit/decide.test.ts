import { type AssignmentRuleView, toSnowflake } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { DecideInput } from '../../domain/decide';
import { decideAssignee } from '../../domain/decide';
import { member } from './member-fixture';

const order = { storeId: '10', wilayaCode: '16', source: 'storefront', total: 5000, productIds: ['7'] };

const rule = (id: string, position: number, targetIds: string[], overrides: Partial<AssignmentRuleView> = {}) => ({
  id,
  position,
  name: `rule ${id}`,
  enabled: true,
  conditions: { wilayaCodes: ['16' as const] },
  targetIds: targetIds.map(toSnowflake),
  ...overrides,
});

const input = (overrides: Partial<DecideInput> = {}): DecideInput => ({
  mode: 'evenly',
  order,
  members: [member('1'), member('2'), member('3')],
  openCounts: new Map([
    ['1', 2],
    ['2', 0],
    ['3', 1],
  ]),
  rules: [],
  productManagerIds: [],
  pointer: null,
  ...overrides,
});

describe('decideAssignee', () => {
  it('gives the order to the member with the fewest open orders in evenly mode', () => {
    // Act
    const decision = decideAssignee(input());

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'evenly', ruleId: null, pointer: null });
  });

  it('gives the order to the next member after the pointer in turn and moves the pointer', () => {
    // Act
    const decision = decideAssignee(input({ mode: 'in-turn', pointer: '1' }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'in-turn', pointer: '2' });
  });

  it('nobody assigns no one even when a rule and a product manager match', () => {
    // Act
    const decision = decideAssignee(
      input({ mode: 'nobody', rules: [rule('50', 0, ['1'])], productManagerIds: ['3'], pointer: '2' }),
    );

    // Assert
    expect(decision).toEqual({ assigneeId: null, reason: null, ruleId: null, skips: [], pointer: '2' });
  });

  it('skips members at the limit, paused, inactive or without orders.view on the store, with their reasons', () => {
    // Arrange
    const members = [
      member('1', { maxOpenOrders: 2 }),
      member('2', { receivingOrders: false }),
      member('3', { active: false }),
      member('4', { ordersView: { storeAccess: 'some', storeIds: ['11'] } }),
      member('5'),
    ];

    // Act
    const decision = decideAssignee(input({ members }));

    // Assert
    expect(decision.assigneeId).toBe('5');
    expect(decision.skips).toEqual(['at-limit', 'paused', 'inactive', 'no-order-access']);
  });

  it('lets the first enabled matching rule by position win over the mode', () => {
    // Arrange
    const rules = [rule('60', 2, ['3']), rule('50', 1, ['1']), rule('40', 0, ['2'], { enabled: false })];

    // Act
    const decision = decideAssignee(input({ rules }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '1', reason: 'rule', ruleId: '50' });
  });

  it('passes over a rule whose conditions do not match', () => {
    // Arrange
    const rules = [rule('50', 0, ['1'], { conditions: { wilayaCodes: ['31'] } })];

    // Act
    const decision = decideAssignee(input({ rules }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'evenly', ruleId: null });
  });

  it('falls through a rule whose targets are all ineligible to the product managers', () => {
    // Arrange
    const members = [member('1', { receivingOrders: false }), member('2'), member('3')];

    // Act
    const decision = decideAssignee(input({ members, rules: [rule('50', 0, ['1'])], productManagerIds: ['3'] }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '3', reason: 'product-manager', ruleId: null });
  });

  it('picks a product manager before the whole team', () => {
    // Act
    const decision = decideAssignee(input({ productManagerIds: ['1', '3'] }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '3', reason: 'product-manager' });
  });

  it('never picks a rule target who is not a member of the business', () => {
    // Act
    const decision = decideAssignee(input({ rules: [rule('50', 0, ['999'])], productManagerIds: ['998'] }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '2', reason: 'evenly' });
  });

  it('never returns the excluded current assignee', () => {
    // Act
    const decision = decideAssignee(input({ exclude: '2', productManagerIds: ['2'] }));

    // Assert
    expect(decision).toMatchObject({ assigneeId: '3', reason: 'evenly' });
  });

  it('assigns no one when no member is eligible', () => {
    // Act
    const decision = decideAssignee(input({ members: [member('1', { active: false })], pointer: '1' }));

    // Assert
    expect(decision).toEqual({ assigneeId: null, reason: null, ruleId: null, skips: ['inactive'], pointer: '1' });
  });
});
