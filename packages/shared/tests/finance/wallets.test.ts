import { describe, expect, it } from 'vitest';
import {
  createWalletBodySchema,
  FINANCE_AMOUNT_MAX,
  FINANCE_NOTE_MAX,
  LEDGER_PAGE_MAX,
  LEDGER_PAGE_SIZE,
  ledgerQuerySchema,
  movementBodySchema,
  setBalanceBodySchema,
  transferBodySchema,
  updateWalletBodySchema,
  WALLET_NAME_MAX,
} from '../../src/index';

const idempotencyKey = '0b0f5f0e-6c1c-4a35-9a53-0d6a8a3f9c11';
const takes = (schema: { safeParse: (body: unknown) => { success: boolean } }, body: object): boolean =>
  schema.safeParse(body).success;

describe('the body that records money', () => {
  const body = { kind: 'spend', walletId: '7', amount: 2_500, idempotencyKey };

  it.each(['add-cash', 'spend', 'capital-add', 'capital-reduce'])('takes %s', (kind) => {
    expect(takes(movementBodySchema, { ...body, kind })).toBe(true);
  });

  it.each([
    ['a kind only the app writes', { kind: 'stock-purchase' }],
    ['0', { amount: 0 }],
    ['a negative amount', { amount: -1 }],
    ['part of a unit', { amount: 10.5 }],
    ['an amount in a string', { amount: '2500' }],
    ['more than a number counts exactly', { amount: Number.MAX_SAFE_INTEGER + 1 }],
    ['a wallet id that is a number', { walletId: 7 }],
    ['a note too long', { note: 'x'.repeat(FINANCE_NOTE_MAX + 1) }],
    ['a note the database cannot hold', { note: 'a\u0000b' }],
    ['no idempotency key', { idempotencyKey: undefined }],
    ['an idempotency key that is no UUID', { idempotencyKey: 'again' }],
    ['a field it does not know', { businessId: '1' }],
  ])('refuses %s', (_case, change) => {
    expect(takes(movementBodySchema, { ...body, ...change })).toBe(false);
  });

  it('takes an amount up to the limit, and no more', () => {
    expect(takes(movementBodySchema, { ...body, amount: FINANCE_AMOUNT_MAX })).toBe(true);
    expect(takes(movementBodySchema, { ...body, amount: FINANCE_AMOUNT_MAX + 1 })).toBe(false);
  });

  it('takes a note of several lines', () => {
    expect(takes(movementBodySchema, { ...body, note: 'rent\nMay' })).toBe(true);
  });
});

describe('the bodies about wallets', () => {
  it.each([
    [true, { name: ' Safe ', currency: 'EUR' }],
    [false, { name: '  ', currency: 'EUR' }],
    [false, { name: 'x'.repeat(WALLET_NAME_MAX + 1), currency: 'EUR' }],
    [false, { name: 'Safe', currency: 'GBP' }],
    [false, { name: 'Safe', currency: 'toString' }],
  ])('a new wallet: %s for %o', (isTaken, body) => {
    expect(takes(createWalletBodySchema, { ...body, idempotencyKey })).toBe(isTaken);
  });

  it.each([
    [true, { name: 'Safe' }],
    [true, { archived: false }],
    [false, {}],
  ])('a changed wallet: %s for %o', (isTaken, body) => {
    expect(takes(updateWalletBodySchema, { ...body, idempotencyKey })).toBe(isTaken);
  });

  it.each([
    [true, { actual: 0, seen: '-40', note: 'counted' }],
    [true, { actual: FINANCE_AMOUNT_MAX, seen: '90071992547409910', note: 'counted' }],
    [false, { actual: FINANCE_AMOUNT_MAX + 1, seen: '0', note: 'counted' }],
    [false, { actual: -1, seen: '0', note: 'counted' }],
    [false, { actual: 5, seen: '0' }],
    [false, { actual: 5, seen: '0', note: ' ' }],
    [false, { actual: 5, note: 'counted' }],
    [false, { actual: 5, seen: '1.5', note: 'counted' }],
  ])('what a wallet really holds: %s for %o', (isTaken, body) => {
    expect(takes(setBalanceBodySchema, { ...body, idempotencyKey })).toBe(isTaken);
  });

  it('a transfer names two wallets and an amount', () => {
    const body = { fromWalletId: '7', toWalletId: '8', amount: 1, idempotencyKey };

    expect(takes(transferBodySchema, body)).toBe(true);
    expect(takes(transferBodySchema, { ...body, toWalletId: undefined })).toBe(false);
    expect(takes(transferBodySchema, { ...body, amount: FINANCE_AMOUNT_MAX })).toBe(true);
    expect(takes(transferBodySchema, { ...body, amount: FINANCE_AMOUNT_MAX + 1 })).toBe(false);
  });
});

describe('the query of the ledger', () => {
  it('reads its lists from comma separated text', () => {
    const query = { walletIds: '7,8', types: 'spend,add-cash', direction: 'out', from: '2026-12-01', limit: '5' };

    expect(ledgerQuerySchema.parse(query)).toEqual({
      ...query,
      walletIds: ['7', '8'],
      types: ['spend', 'add-cash'],
      limit: 5,
    });
  });

  it('asks for a page of the usual size when no limit is named', () => {
    expect(ledgerQuerySchema.parse({})).toEqual({ limit: LEDGER_PAGE_SIZE });
  });

  it.each([
    { walletIds: 'x' },
    { types: 'gift' },
    { direction: 'up' },
    { from: '2026-02-30' },
    { from: '2026-12-02', to: '2026-12-01' },
    { limit: '0' },
    { limit: String(LEDGER_PAGE_MAX + 1) },
    { limit: '1.5' },
    { walletId: '7' },
  ])('refuses %o', (query) => {
    expect(takes(ledgerQuerySchema, query)).toBe(false);
  });
});
