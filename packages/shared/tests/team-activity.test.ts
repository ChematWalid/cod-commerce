import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_ACTIONS,
  ALL_STORES_ONLY_ACTIVITY_ACTIONS,
  isAllStoresOnlyActivityAction,
  teamCommissionActivityDiffSchema,
  teamMemberActivityDiffSchema,
} from '../src/index';

const MEMBER_ID = '7300000000000000001';
const COMMISSION_ID = '7300000000000000002';

describe('team member activity diff (D216)', () => {
  it('accepts the member id, a display name and the names of the changed fields', () => {
    // Arrange
    const diff = { memberId: MEMBER_ID, displayName: 'Amina B.', changedFields: ['roles', 'baseSalary'] };

    // Act
    const result = teamMemberActivityDiffSchema.safeParse(diff);

    // Assert
    expect(result.success).toBe(true);
  });

  it('accepts an invited member that has no display name yet', () => {
    const result = teamMemberActivityDiffSchema.safeParse({
      memberId: MEMBER_ID,
      displayName: null,
      changedFields: [],
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['baseSalary', 45_000],
    ['amount', 45_000],
    ['commissionValue', 500],
    ['value', 500],
    ['email', 'amina@example.test'],
    ['token', 'raw'],
    ['tokenHash', 'abc'],
  ])('refuses a diff that carries %s', (key, value) => {
    // Arrange
    const diff = { memberId: MEMBER_ID, displayName: 'Amina B.', changedFields: [], [key]: value };

    // Act
    const result = teamMemberActivityDiffSchema.safeParse(diff);

    // Assert
    expect(result.success).toBe(false);
  });

  it('refuses a changed-field entry that is not a known field name', () => {
    const result = teamMemberActivityDiffSchema.safeParse({
      memberId: MEMBER_ID,
      displayName: 'Amina B.',
      changedFields: ['45000'],
    });

    expect(result.success).toBe(false);
  });

  it('refuses an email used as the display name', () => {
    const result = teamMemberActivityDiffSchema.safeParse({
      memberId: MEMBER_ID,
      displayName: 'amina@example.test',
      changedFields: [],
    });

    expect(result.success).toBe(false);
  });
});

describe('team commission activity diff (D216)', () => {
  it('accepts the config id, its name and the names of the changed fields', () => {
    const result = teamCommissionActivityDiffSchema.safeParse({
      commissionConfigId: COMMISSION_ID,
      name: 'Confirmers',
      changedFields: ['value', 'basis'],
    });

    expect(result.success).toBe(true);
  });

  it('refuses a commission diff that carries the value', () => {
    const result = teamCommissionActivityDiffSchema.safeParse({
      commissionConfigId: COMMISSION_ID,
      name: 'Confirmers',
      changedFields: ['value'],
      value: 500,
    });

    expect(result.success).toBe(false);
  });
});

const MONEY_ACTIONS = [
  ACTIVITY_ACTIONS.WALLET_CREATED,
  ACTIVITY_ACTIONS.WALLET_RENAMED,
  ACTIVITY_ACTIONS.WALLET_ARCHIVED,
  ACTIVITY_ACTIONS.WALLET_RESTORED,
  ACTIVITY_ACTIONS.WALLET_BALANCE_CORRECTED,
  ACTIVITY_ACTIONS.CASH_ADDED,
  ACTIVITY_ACTIONS.CASH_SPENT,
  ACTIVITY_ACTIONS.CASH_MOVED,
  ACTIVITY_ACTIONS.CAPITAL_ADDED,
  ACTIVITY_ACTIONS.CAPITAL_REDUCED,
  ACTIVITY_ACTIONS.CARRIER_CHARGE_PAID,
  ACTIVITY_ACTIONS.CARRIER_CHARGE_CORRECTED,
  ACTIVITY_ACTIONS.CARRIER_PAYOUT_OWED_BACK_CORRECTED,
  ACTIVITY_ACTIONS.CARRIER_CHARGE_PAYMENT_UNDONE,
  ACTIVITY_ACTIONS.CARRIER_COLLECTION_RECORDED,
  ACTIVITY_ACTIONS.CARRIER_COLLECTION_UNDONE,
  ACTIVITY_ACTIONS.CARRIER_OPENING_BALANCE_RECORDED,
  ACTIVITY_ACTIONS.RETURN_FEE_CHANGED,
  ACTIVITY_ACTIONS.FIXED_COSTS_TOLD,
  ACTIVITY_ACTIONS.EXPENSE_ADDED,
  ACTIVITY_ACTIONS.EXPENSE_CHANGED,
  ACTIVITY_ACTIONS.EXPENSE_STOPPED,
  ACTIVITY_ACTIONS.EXPENSE_CORRECTED,
  ACTIVITY_ACTIONS.SALARY_CORRECTED,
  ACTIVITY_ACTIONS.AD_SPEND_RECORDED,
  ACTIVITY_ACTIONS.AD_SPEND_CORRECTED,
  ACTIVITY_ACTIONS.EXCHANGE_RATE_SET,
];

describe('activity rows only all-store viewers see (D217)', () => {
  it('holds every team and money action and the member-access change, and no role action', () => {
    // Arrange
    const teamActions = Object.values(ACTIVITY_ACTIONS).filter((action) => action.startsWith('team.'));
    const expected = [...teamActions, ...MONEY_ACTIONS, ACTIVITY_ACTIONS.MEMBER_ACCESS_CHANGED];

    // Act
    const restricted = [...ALL_STORES_ONLY_ACTIVITY_ACTIONS];

    // Assert
    expect(restricted.sort()).toEqual(expected.sort());
  });

  it.each(MONEY_ACTIONS)('hides %s, since the money is of the whole business (D6326)', (action) => {
    expect(isAllStoresOnlyActivityAction(action)).toBe(true);
  });

  it('leaves the product studies to every viewer', () => {
    expect(isAllStoresOnlyActivityAction(ACTIVITY_ACTIONS.PRODUCT_STUDY_CREATED)).toBe(false);
  });

  it('answers per action', () => {
    expect(isAllStoresOnlyActivityAction(ACTIVITY_ACTIONS.SALARY_PAID)).toBe(true);
    expect(isAllStoresOnlyActivityAction(ACTIVITY_ACTIONS.MEMBER_ACCESS_CHANGED)).toBe(true);
    expect(isAllStoresOnlyActivityAction(ACTIVITY_ACTIONS.ROLE_CREATED)).toBe(false);
    expect(isAllStoresOnlyActivityAction('unknown.action')).toBe(false);
  });
});
