import { asOperationContext as asOffersContext, OfferAdminService } from '@cod/plugin-offers';
import { type OfferInput, type PublicOrderDraftInput, type PublicQuote, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { beforeAll, describe, expect, it } from 'vitest';
import { type DraftSpec, accepted, aQuotedDraft, intakeSuite, quoteOf, submit } from './order-intake-http-kit';
import { aVariant, storeContext } from './order-mechanics-kit';

const suite = intakeSuite(977, 'test-order-intake-per-buyer');
const LIST_PRICE = 3_500;
const PHONE = '0555000888';
const held = {} as { prior: string; returning: string; limited: string; limitedOfferId: string };

const storeA = () => suite.fixtures.a.stores[0];

/** The offer rules a test varies. */
type OfferRules = Partial<Pick<OfferInput, 'eligibility' | 'perBuyerLimit'>>;

/** A published 20 % product offer on `variantId` that combines with other product offers; its id. */
// eslint-disable-next-line max-params -- test fixture: who, where, which line, which rules
async function aProductOffer(
  app: INestApplication,
  business: BusinessFixture,
  store: StoreFixture,
  variantId: string,
  rules: OfferRules,
): Promise<string> {
  const scope = { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) };
  const ctx = asOffersContext(await storeContext(app, store, 'admin'));
  const offers = app.get(OfferAdminService);
  const draft = await offers.createDraft(ctx, scope, {
    kind: 'product_discount',
    title: `Offer on ${variantId}`,
    config: { valueType: 'percent', value: 20, appliesTo: 'targets' },
    targets: [{ refType: 'variant', refId: variantId }],
    combinesWith: { product: true },
    ...rules,
  });
  await offers.publish(ctx, scope, draft.id);
  return draft.id;
}

/** The cart: a line only a returning buyer's offer prices, and a line of the once-per-buyer offer. */
const cartSpec = (): DraftSpec => ({
  variantId: held.returning,
  phone: PHONE,
  extra: {
    orderItems: [
      { variantId: held.returning, quantity: 1 },
      { variantId: held.limited, quantity: 1 },
    ],
  },
});

/** A history-priced token of the cart: the 409 a history-free one gets, as the buyer's history changes its total. */
async function aHistoryPricedDraft(): Promise<PublicOrderDraftInput> {
  const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), cartSpec());
  const answer = await submit(suite.app, storeA().id, draft);
  expect(answer.status).toBe(409);
  const quote = quoteOf(answer);
  expect(quote.applied.map((use) => use.offerId)).toContain(held.limitedOfferId);
  return { ...draft, quoteToken: quote.quoteToken ?? 'no token' };
}

beforeAll(async () => {
  const { app, fixtures } = suite;
  held.prior = await aVariant(app, storeA(), 'Kaftan', LIST_PRICE);
  held.returning = await aVariant(app, storeA(), 'Gandoura', LIST_PRICE);
  held.limited = await aVariant(app, storeA(), 'Burnous', LIST_PRICE);
  await aProductOffer(app, fixtures.a, storeA(), held.returning, { eligibility: { audience: 'returning' } });
  held.limitedOfferId = await aProductOffer(app, fixtures.a, storeA(), held.limited, { perBuyerLimit: 1 });
  const prior = await aQuotedDraft(app, fixtures.a, storeA(), { variantId: held.prior, phone: PHONE });
  expect((await submit(app, storeA().id, prior.draft)).status).toBe(201);
});

describe('history-priced tokens and a once-per-buyer offer (P3.S4, D3404)', () => {
  let refused: { draft: PublicOrderDraftInput; quote: PublicQuote };

  it('refuses a second history-priced token whose offer the first order used up', async () => {
    // Arrange
    const first = await aHistoryPricedDraft();
    const second = await aHistoryPricedDraft();
    expect((await submit(suite.app, storeA().id, first)).status).toBe(201);

    // Act
    const answer = await submit(suite.app, storeA().id, second);

    // Assert
    expect(answer.status).toBe(409);
    refused = { draft: second, quote: quoteOf(answer) };
    expect(refused.quote.applied.map((use) => use.offerId)).not.toContain(held.limitedOfferId);
  });

  it('re-submitting the refused answer places the order without the used offer', async () => {
    // Arrange
    const resubmitted = { ...refused.draft, quoteToken: refused.quote.quoteToken };

    // Act
    const answer = await submit(suite.app, storeA().id, resubmitted);

    // Assert
    expect(answer.status).toBe(201);
    expect(accepted(answer).total).toBe(refused.quote.total);
  });
});
