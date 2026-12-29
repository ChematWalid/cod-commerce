import { type CartLineFacts, type PublicOrderDraftInput, toBusinessId, toStoreId } from '@cod/shared';
import { makePack } from '@cod/testing';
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
  publicQuoteOf,
  quoteOf,
  submit,
} from './order-intake-http-kit';
import { aTrackedVariant, aVariant, sqlOf, stopOrdersOf, storeContext } from './order-mechanics-kit';
import { packLines } from './packs-kit';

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

async function placedByStaff(line: CartLineFacts) {
  const { orderClient } = aDraftOf({ variantId: line.variantId });
  return suite.app.get(DashboardOrderPlacer).place(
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
      lines: [line],
    },
  );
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
    const byStaff = await placedByStaff({ variantId, quantity: 1, contents: null });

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

describe("an order for a pack that holds what can't be ordered any more", () => {
  const placedOf = (draft: PublicOrderDraftInput) =>
    codOrdersWhere(suite.app, '"quoteHash"', quoteHashOf(draft.quoteToken));

  const packOf = async (name: string, ...variantIds: readonly string[]): Promise<string> => {
    const pack = await aVariant(suite.app, shop().store, `${name} pack`, LIST_PRICE);
    await makePack(sqlOf(suite.app), { ...shop(), packVariantId: pack }, [{ variantIds, quantity: 1 }]);
    return pack;
  };

  const quotedLines = async (orderItems: PublicOrderDraftInput['orderItems']): Promise<PublicOrderDraftInput> => {
    const draft = aDraftOf({ variantId: '1', extra: { orderItems } });
    const { quoteToken } = await publicQuoteOf(suite.app, shop().business, shop().store, draft);
    if (quoteToken === null) throw new Error('the pack got no token');
    return { ...draft, quoteToken };
  };

  it.each([
    ['chosen', false, 'pack-changed'],
    ['pinned', true, 'sold-out'],
  ])(
    'refuses an uncounted dress stopped by hand, %s in it, and staff still order it',
    async (how, isPinned, reason) => {
      const red = await aVariant(suite.app, shop().store, `Dress ${how} red`, LIST_PRICE);
      const blue = await aVariant(suite.app, shop().store, `Dress ${how} blue`, LIST_PRICE);
      const pack = await packOf(`Dress ${how}`, ...(isPinned ? [red] : [red, blue]));
      const draft = await quotedLines(packLines(pack, red));
      await stopOrdersOf(suite.app, shop(), red, true);

      const refused = await send(draft);
      const byStaff = await placedByStaff({
        variantId: pack,
        quantity: 1,
        contents: [{ variantId: red, quantity: 1 }],
      });

      expect(refused.status).toBe(409);
      expect(quoteOf(refused).lineProblems).toEqual([{ variantId: pack, reason, line: 0 }]);
      expect(JSON.stringify(refused.body)).not.toContain(`"${red}"`);
      expect(await placedOf(draft)).toBe(0);
      expect(byStaff.orderNumber).toMatch(/^#\d+$/);
    },
  );

  it('refuses the colour that is out since the quote and places the other one', async () => {
    const red = await aStoppedCounted('Colour out red', 1);
    const blue = await aTrackedVariant(suite.app, shop().store, 'Colour out blue', {
      listPrice: LIST_PRICE,
      stockOnHand: 3,
    });
    const pack = await packOf('Colour out', red, blue);
    const [late, other] = [await quotedLines(packLines(pack, red)), await quotedLines(packLines(pack, blue))];
    const first = await quotedDraft(red, 1, OTHER_PHONE);

    const taken = await send(first.draft);
    const refused = await send(late);
    const placed = await send(other);

    expect([taken.status, refused.status, placed.status]).toEqual([201, 409, 201]);
    expect(quoteOf(refused).lineProblems).toEqual([{ variantId: pack, reason: 'pack-changed', line: 0 }]);
    expect(await placedOf(late)).toBe(0);
  });

  it('refuses one alone and one in a pack when a single unit is left', async () => {
    const red = await aStoppedCounted('Last dress red', 2);
    const pack = await packOf('Last dress', red);
    const late = await quotedLines([{ variantId: red, quantity: 1 }, ...packLines(pack, red)]);
    const first = await quotedDraft(red, 1, OTHER_PHONE);

    const taken = await send(first.draft);
    const refused = await send(late);

    expect([taken.status, refused.status]).toEqual([201, 409]);
    expect(quoteOf(refused).lineProblems).toEqual([
      { variantId: red, reason: 'too-few-left' },
      { variantId: pack, reason: 'too-few-left', line: 1 },
    ]);
    expect(await placedOf(late)).toBe(0);
  });
});
