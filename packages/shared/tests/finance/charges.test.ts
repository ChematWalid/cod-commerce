import { describe, expect, it } from 'vitest';
import {
  chargeCorrectionBodySchema,
  chargePaymentBodySchema,
  chargesQuerySchema,
  chargeUndoBodySchema,
  FINANCE_AMOUNT_MAX,
  FINANCE_DEFAULTS,
  financeSettingsBodySchema,
  LEDGER_PAGE_SIZE,
  MONEY_MAX_DZD,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('the body that pays the charges of a carrier', () => {
  const body = { walletId: '7', amount: 200, idempotencyKey };

  it.each([
    [true, {}],
    [true, { note: 'at the counter' }],
    [true, { note: 'عند المكتب\nthe rest later' }],
    [false, { note: 'paid \u202E002' }],
    [false, { note: 'paid \uD83D' }],
    [true, { amount: FINANCE_AMOUNT_MAX }],
    [false, { amount: 0 }],
    [false, { amount: -200 }],
    [false, { amount: FINANCE_AMOUNT_MAX + 1 }],
    [false, { walletId: undefined }],
    [false, { carrierAccountId: '8' }],
    [false, { idempotencyKey: undefined }],
  ])('is taken: %s, with %j', (isTaken, change) => {
    expect(takes(chargePaymentBodySchema, { ...body, ...change })).toBe(isTaken);
  });
});

describe('the body that says what a carrier really billed', () => {
  it.each([
    [true, { amount: 0, note: 'not billed' }],
    [true, { amount: 150, note: 'billed less' }],
    [false, { amount: 150 }],
    [false, { amount: 150, note: ' ' }],
    [false, { amount: -1, note: 'a refund' }],
    [false, { amount: 1.5, note: 'a half' }],
  ])('is taken: %s, with %j', (isTaken, body) => {
    expect(takes(chargeCorrectionBodySchema, { ...body, idempotencyKey })).toBe(isTaken);
  });
});

describe('the body that undoes a payment', () => {
  it('needs a note', () => {
    expect(takes(chargeUndoBodySchema, { note: 'paid the wrong courier', idempotencyKey })).toBe(true);
    expect(takes(chargeUndoBodySchema, { idempotencyKey })).toBe(false);
  });
});

describe('the default return fee', () => {
  it.each([
    [true, 0],
    [true, MONEY_MAX_DZD],
    [false, MONEY_MAX_DZD + 1],
    [false, -1],
    [false, null],
  ])('is taken: %s, at %j', (isTaken, returnFee) => {
    expect(takes(financeSettingsBodySchema, { returnFee, idempotencyKey })).toBe(isTaken);
  });

  it('starts at 200', () => {
    expect(FINANCE_DEFAULTS).toEqual({ returnFee: 200 });
  });
});

describe('the query of the charges', () => {
  it('gives a page of the usual size, and takes no other field', () => {
    expect(chargesQuerySchema.parse({})).toEqual({ limit: LEDGER_PAGE_SIZE });
    expect(takes(chargesQuerySchema, { carrierAccountId: '8' })).toBe(false);
  });
});
