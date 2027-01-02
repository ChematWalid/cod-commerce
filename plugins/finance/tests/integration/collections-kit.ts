import {
  type CarrierCashSummaryView,
  type CarrierCashView,
  type CollectionView,
  type HeldOrdersView,
} from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { beforeAll, expect } from 'vitest';
import { financeApiKit } from './finance-api-kit';
import { heldOrdersKit } from './held-orders-kit';

export const OPENING_DAY = { deliveredBefore: '2026-12-01' };

export const refusalOf = ({ status, body }: StoreRestAnswer) => [status, (body as { code?: string }).code];

export function collectionsKit(snowflakeWorkerId: number) {
  const kit = financeApiKit(snowflakeWorkerId);
  const held = heldOrdersKit(kit, snowflakeWorkerId * 1_000);
  beforeAll(async () => {
    await kit.store().asOwner(kit.a());
  });

  const newCarrier = (account = {}) => kit.makeCarrier(kit.a().businessId, account);
  const cashOf = async (carrierId: string): Promise<CarrierCashView | undefined> => {
    const answer = await kit.cashSummary();
    expect(answer.status, answer.text).toBe(200);
    const { carriers } = answer.body as CarrierCashSummaryView;
    return carriers.find(({ carrierAccountId }) => carrierAccountId === carrierId);
  };
  const ordersOf = async (carrierId: string, query = {}): Promise<HeldOrdersView> => {
    const answer = await kit.heldOrders(carrierId, query);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as HeldOrdersView;
  };
  const keyOf = async (carrierId: string): Promise<string> => (await ordersOf(carrierId)).heldKey;
  const collected = async (
    carrierId: string,
    body: Readonly<Record<string, unknown>> = {},
  ): Promise<CollectionView> => {
    const byDefault = { walletId: null, note: 'not into a wallet' };
    const payout = { deliveryAgentId: carrierId, heldKey: await keyOf(carrierId), ...byDefault, ...body };
    const answer = await kit.collect(payout);
    expect(answer.status, answer.text).toBe(201);
    return answer.body as CollectionView;
  };

  const opened = async (carrierId: string, change: Readonly<Record<string, unknown>> = {}) => {
    const { heldKey, charges } = await ordersOf(carrierId, OPENING_DAY);
    const body = { deliveryAgentId: carrierId, ...OPENING_DAY, heldKey, note: 'before we began', ...change };
    return { shown: Number(charges), answer: await kit.openBalance(body) };
  };

  return { ...kit, ...held, newCarrier, cashOf, ordersOf, keyOf, collected, opened };
}
