import { toBusinessId, toStoreId } from '@cod/shared';
import { RequestContextService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { asOperationContext, DashboardOrderPlacer, HoldReview } from '../../index';
import { quoteHashOf } from '../../domain/intake-request';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import {
  accepted,
  aDraftOf,
  aQuotedDraft,
  codOrdersWhere,
  intakeSuite,
  quoteOf,
  submit,
} from './order-intake-http-kit';
import { aTrackedVariant, aVariant, stopOrdersOf, storeContext } from './order-mechanics-kit';

const suite = intakeSuite(947, 'test-order-intake-stock');
const LIST_PRICE = 2_400;
const OTHER_PHONE = '0555777001';

const shop = () => ({ business: suite.fixtures.a, store: suite.fixtures.a.stores[0] });
const quotedDraft = (variantId: string, quantity = 1, phone = '0555123456') =>
  aQuotedDraft(suite.app, shop().business, shop().store, { variantId, quantity, phone });
const send = (draft: unknown) => submit(suite.app, shop().store.id, draft);

async function aStoppedCounted(name: string, stockOnHand: number): Promise<string> {
  const variantId = await aTrackedVariant(suite.app, shop().store, name, { listPrice: LIST_PRICE, stockOnHand });
  await stopOrdersOf(suite.app, shop(), variantId);
  return variantId;
}

describe("an order for what can't be ordered any more", () => {
  it.each([
    ['the last unit', 1, 1, 'sold-out'],
    ['one of the units it needs', 2, 2, 'too-few-left'],
  ] as const)('names the line when another buyer takes %s first', async (name, stockOnHand, quantity, reason) => {
    const variantId = await aStoppedCounted(`Taken ${name}`, stockOnHand);
    const late = await quotedDraft(variantId, quantity);
    const first = await quotedDraft(variantId, 1, OTHER_PHONE);

    const placed = await send(first.draft);
    const refused = await send(late.draft);

    expect(placed.status).toBe(201);
    expect(refused.status).toBe(409);
    expect(quoteOf(refused)).toMatchObject({
      available: false,
      quoteToken: null,
      lineProblems: [{ variantId, reason }],
    });
    expect(await codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(late.draft.quoteToken))).toBe(0);
  });

  it('gives the last unit to one of two buyers at once and tells the other it is sold out', async () => {
    const variantId = await aStoppedCounted('Contested last unit', 1);
    const drafts = [await quotedDraft(variantId), await quotedDraft(variantId, 1, OTHER_PHONE)];

    const answers = await Promise.all(drafts.map(({ draft }) => send(draft)));

    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409]);
    const refused = answers.find(({ status }) => status === 409);
    expect(refused && quoteOf(refused).lineProblems).toEqual([{ variantId, reason: 'sold-out' }]);
  });

  it('names an uncounted product stopped after the quote, and staff still order it', async () => {
    const variantId = await aVariant(suite.app, shop().store, 'Stopped after the quote', LIST_PRICE);
    const { draft } = await quotedDraft(variantId);
    await stopOrdersOf(suite.app, shop(), variantId, true);

    const refused = await send(draft);
    const { orderClient } = aDraftOf({ variantId });
    const byStaff = await suite.app.get(DashboardOrderPlacer).place(
      await storeContext(suite.app, shop().store, 'admin'),
      { businessId: shop().business.businessId, storeId: shop().store.id },
      {
        client: {
          name: orderClient.name,
          phone: '+213555777002',
          wilayaCode: orderClient.provinceCode,
          communeOns: orderClient.townOns,
          address: null,
          deliveryType: 'home',
          note: null,
        },
        lines: [{ variantId, quantity: 1, contents: null }],
      },
    );

    expect(refused.status).toBe(409);
    expect(quoteOf(refused).lineProblems).toEqual([{ variantId, reason: 'sold-out' }]);
    expect(byStaff.orderNumber).toMatch(/^#\d+$/);
  });

  it('stays held when the gate held it, and staff still release it after the product was stopped', async () => {
    const variantId = await aVariant(suite.app, shop().store, 'Stopped while held', LIST_PRICE);
    const { draft } = await quotedDraft(variantId, 1, '0555777003');
    vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
      verdict: 'hold',
      reasons: [{ code: 'TURNSTILE_FAILED' }],
      device: null,
    });
    const held = accepted(await send(draft));
    await stopOrdersOf(suite.app, shop(), variantId, true);
    const ctx = await suite.app.get(RequestContextService).create({ apiType: 'admin' });
    const reach = { businessId: toBusinessId(shop().business.businessId), storeIds: [toStoreId(shop().store.id)] };

    const released = await suite.app.get(HoldReview).release(asOperationContext(ctx), reach, held.id);

    expect(held.track).toBeNull();
    expect(released.kind).toBe('released');
  });
});
