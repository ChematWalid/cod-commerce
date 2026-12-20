import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { type PublicOrderDraftInput, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import {
  accepted,
  aQuotedDraft,
  type IntakeSuite,
  submit,
} from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import type { orderEditKit } from './order-edit-kit';
import type { RestAnswer } from './settings-api-kit';

/** A code with room for every order of a file, and one a single order uses up. */
export const ROOMY = 'ROOMY50';
export const ONCE = 'ONCE1';
/** A code a test deletes after the order used it. */
export const DOOMED = 'DOOMED1';

/** One business's first store with two limited automatic offers and a code offer with limited codes. */
export interface LimitedStore {
  readonly business: BusinessFixture;
  readonly store: StoreFixture;
  readonly offerId: string;
  readonly otherOfferId: string;
  readonly codeOfferId: string;
  /** The variant of `offerId`, of `otherOfferId` and of the code offer. */
  readonly plain: string;
  readonly other: string;
  readonly coded: string;
}

/** A placed order's public and Vendure ids. */
export interface PlacedOrder {
  readonly codOrderId: string;
  readonly orderId: string;
}

/** One line of a placement. */
export interface UsesLine {
  readonly variantId: string;
  readonly quantity: number;
}

/**
 * The setup and calls the offer-use tests share (issue 528): limited offers and codes on a real store, placements
 * through the public order form and the counts they move.
 */
export function orderUsesKit(suite: IntakeSuite, kit: ReturnType<typeof orderEditKit>) {
  /** `business`'s first store: 10 % and 15 % automatic offers limited to 100 uses, a 5 % code offer; all combinable. */
  async function limitedStoreOf(business: BusinessFixture): Promise<LimitedStore> {
    const store = business.stores[0];
    const variant = (name: string, listPrice: number) =>
      aTrackedVariant(suite.app, store, name, { listPrice, stockOnHand: 200 });
    const [plain, other, coded] = [
      await variant('Uses plain', 2_000),
      await variant('Uses other', 2_500),
      await variant('Uses coded', 3_000),
    ];
    const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
    const ctx = asOffersContext(await storeContext(suite.app, store, 'admin'));
    const offers = suite.app.get(OfferAdminService);
    const discount = async (refId: string, value: number, method: 'automatic' | 'codes') => {
      const draft = await offers.createDraft(ctx, scope, {
        kind: 'product_discount',
        title: `Limited ${String(value)}`,
        config: { valueType: 'percent', value, appliesTo: 'targets' },
        targets: [{ refType: 'variant', refId }],
        combinesWith: { product: true },
        ...(method === 'codes' ? { method } : { totalUsageLimit: 100 }),
      });
      await offers.publish(ctx, scope, draft.id);
      return draft.id;
    };
    const [offerId, otherOfferId, codeOfferId] = [
      await discount(plain, 10, 'automatic'),
      await discount(other, 15, 'automatic'),
      await discount(coded, 5, 'codes'),
    ];
    await suite.app.get(OfferCodesService).add(ctx, scope, codeOfferId, [
      { code: ROOMY, usageLimit: 50 },
      { code: ONCE, usageLimit: 1 },
      { code: DOOMED, usageLimit: 5 },
    ]);
    return { business, store, offerId, otherOfferId, codeOfferId, plain, other, coded };
  }

  /** A signed draft of `lines` (one plain and one coded by default) with `code` for the buyer `phone`. */
  async function draftFor(on: LimitedStore, phone: string, code = ROOMY, lines?: readonly UsesLine[]) {
    const orderItems = lines ?? [
      { variantId: on.plain, quantity: 1 },
      { variantId: on.coded, quantity: 1 },
    ];
    const spec = { variantId: on.plain, phone, extra: { orderItems: [...orderItems], codes: [code] } };
    return (await aQuotedDraft(suite.app, on.business, on.store, spec)).draft;
  }

  /** Submits a signed draft as the buyer does. @throws Error unless it is placed (201). */
  async function submitDraft(on: LimitedStore, draft: PublicOrderDraftInput): Promise<PlacedOrder> {
    const answer = await submit(suite.app, on.store.id, draft);
    if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
    const codOrderId = accepted(answer).id;
    const [row] = await kit
      .http()
      .sql<{ orderId: number }>('SELECT "orderId" FROM cod_order WHERE id = $1', [codOrderId]);
    return { codOrderId, orderId: String(row?.orderId) };
  }

  const placeFor = async (on: LimitedStore, phone: string, code = ROOMY, lines?: readonly UsesLine[]) =>
    submitDraft(on, await draftFor(on, phone, code, lines));

  /** The stored use count of offer `offerId`. */
  const offerUsesOf = async (offerId: string): Promise<number | undefined> =>
    (await kit.http().sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_offer WHERE id = $1', [offerId]))[0]?.n;

  /** The automatic offer's and the code's stored use counts in `on`'s store. */
  const usesOf = async (on: LimitedStore, code = ROOMY) => {
    const [coded] = await kit
      .http()
      .sql<{ n: number }>('SELECT "usageCount" AS n FROM offers_code WHERE "offerId" = $1 AND code = $2', [
        on.codeOfferId,
        code,
      ]);
    return { offer: await offerUsesOf(on.offerId), code: coded?.n };
  };

  const cancel = (codOrderId: string): Promise<RestAnswer> =>
    kit.http().rest('POST', `/orders/cancel/${codOrderId}`, {});
  const restore = (codOrderId: string): Promise<RestAnswer> =>
    kit.http().rest('PATCH', `/orders/${codOrderId}`, { status: 'pending' });
  const merge = (codOrderId: string): Promise<RestAnswer> => kit.http().rest('POST', `/orders/${codOrderId}/merge`);

  return { limitedStoreOf, draftFor, submitDraft, placeFor, offerUsesOf, usesOf, cancel, restore, merge };
}
