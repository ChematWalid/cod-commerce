import { randomUUID } from 'node:crypto';
import { MemberThrottle, RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import { FINANCE_ERROR_CODES as C } from '@cod/shared';
import { expect, it, vi } from 'vitest';
import { WALLETS_MAX } from '../../domain/constants';
import { collectionsKit, refusalOf } from './collections-kit';

const kit = collectionsKit(853);
const { a, collect, create, keyOf, newCarrier, openBalance, order, previewCollection, store, undoCollection } = kit;

const BUDGET = 'finance-collection-actor';
const { capacity } = RATE_LIMIT_POLICIES[BUDGET];
const BURST = capacity * 2;

async function heldPayout() {
  const carrier = await newCarrier();
  await order(a(), carrier, 2_000);
  const held = { deliveryAgentId: carrier, heldKey: await keyOf(carrier), note: 'agreed' };
  return { held, payout: { ...held, walletId: null, idempotencyKey: randomUUID() } };
}

it('recording, an opening balance and an undo spend one budget of a member, repeats of one request included', async () => {
  const { held, payout } = await heldPayout();
  const spend = vi.spyOn(kit.app().get(MemberThrottle), 'spend');

  await collect(payout);
  await collect(payout);
  await openBalance({ ...held, deliveredBefore: '2026-12-20' });
  await undoCollection('1');
  await previewCollection({ ...held, note: undefined });

  const spenders = spend.mock.calls
    .filter(([policy]) => policy === BUDGET)
    .map(([, { businessId, userId }]) => [businessId, userId]);
  spend.mockRestore();
  expect(spenders).toHaveLength(4);
  expect(new Set(spenders.map(String)).size).toBe(1);
  expect(spenders[0]?.[0]).toBe(a().businessId);
});

it('a member who saves too often is refused, and another one is not', async () => {
  const { payout } = await heldPayout();
  await collect(payout);

  const statuses = (await Promise.all(Array.from({ length: BURST }, () => collect(payout)))).map(
    ({ status }) => status,
  );

  expect(new Set(statuses)).toEqual(new Set([201, 429]));
  await store().signInAsMember(a(), ['finance.collections.record', 'finance.carrier-cash.view']);
  expect((await collect(payout)).status).toBe(201);
  await store().asOwner(a());
});

it('a business that has every wallet it may have makes no other one', async () => {
  await kit.wallets();
  for (let made = 1; made < WALLETS_MAX; made += 1) await kit.makeWallet(a().businessId);

  expect(refusalOf(await create({ name: 'Safe', currency: 'DZD' }))).toEqual([409, C.WALLET_LIMIT_REACHED]);
});
