import { randomUUID } from 'node:crypto';
import { RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { expect, it } from 'vitest';
import { WALLETS_MAX } from '../../domain/constants';
import { collectionsKit, refusalOf } from './collections-kit';

const kit = collectionsKit(853);
const { a, collect, create, keyOf, newCarrier, openBalance, order, previewCollection, store, undoCollection } = kit;

const { capacity } = RATE_LIMIT_POLICIES['finance-collection-actor'];
const REFILLED_MEANWHILE = 60;

it('recording, an opening balance and an undo share one budget of a member, repeats of one request included', async () => {
  const carrier = await newCarrier();
  await order(a(), carrier, 2_000);
  const held = { deliveryAgentId: carrier, heldKey: await keyOf(carrier), note: 'agreed' };
  const payout = { ...held, walletId: null, idempotencyKey: randomUUID() };
  const opening = { ...held, deliveredBefore: '2026-12-20' };

  const statuses = [(await collect(payout)).status];
  while (statuses.at(-1) === 201 && statuses.length <= capacity + REFILLED_MEANWHILE) {
    statuses.push((await collect(payout)).status);
  }
  const over = [await collect(payout), await openBalance(opening), await undoCollection('1')];

  expect(statuses.length).toBeGreaterThan(capacity);
  expect(over.map(({ status }) => status)).toEqual([429, 429, 429]);
  expect((await previewCollection({ ...held, note: undefined })).status).not.toBe(429);
  await store().signInAsMember(a(), ['finance.collections.record', 'finance.carrier-cash.view']);
  expect((await collect(payout)).status).toBe(201);
  await store().asOwner(a());
});

it('a business that has every wallet it may have makes no other one', async () => {
  await kit.wallets();
  for (let made = 1; made < WALLETS_MAX; made += 1) await kit.makeWallet(a().businessId);

  expect(refusalOf(await create({ name: 'Safe', currency: 'DZD' }))).toEqual([409, C.WALLET_LIMIT_REACHED]);
});
