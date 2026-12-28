import { QUOTE_TTL_SECONDS } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { PricingService, PUBLIC_QUOTE_OPTIONS, STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import type { ActiveStorePort } from '../../domain/ports/active-store.port';
import type { PricingSnapshotSource } from '../../domain/ports/pricing-snapshot-source.port';
import type { QuotePayload } from '../../domain/token/quote-token';
import { T0 } from '../support/builders';
import { scopeA } from '../support/offer-records';
import { aRequest, setUpPricing, NO_PROBLEMS, NO_SIGNALS } from '../support/pricing-service';
import { aQuoteKey } from '../support/quote-keys';
import { payloadOf, signedRaw, tampered } from '../support/quote-token';

const SECOND_MS = 1_000;
const PHONE = '0555123456';

/** A cart with the buyer's phone, so the history mode matters to the quote. */
const aPhoneCart = () => aRequest(2, { phone: PHONE });

/** The pricing service, a public (history-free) token and a checkout (history-priced) token for the same cart. */
async function quotedBothWays() {
  const pricing = setUpPricing();
  const ctx = pricing.stores.contextOf(scopeA);
  const publicQuote = await pricing.service.quoteForScope(ctx, scopeA, aPhoneCart(), PUBLIC_QUOTE_OPTIONS);
  const checkoutQuote = await pricing.service.quoteForScope(ctx, scopeA, aPhoneCart(), STAFF_QUOTE_OPTIONS);
  const verify = (token: string, at?: Date) =>
    pricing.service.verifyQuoteForScope(ctx, scopeA, token, aPhoneCart(), { at });
  return {
    ...pricing,
    publicToken: publicQuote.quoteToken ?? '',
    checkoutToken: checkoutQuote.quoteToken ?? '',
    verify,
  };
}

const throwing = (): never => {
  throw new Error('the database must not be read');
};

describe('quote token buyer-history claim', () => {
  it('a public quote token carries bh 0 and verifies as not history priced', async () => {
    // Arrange
    const { publicToken, verify } = await quotedBothWays();

    // Act
    const verdict = await verify(publicToken);

    // Assert
    expect(payloadOf(publicToken).bh).toBe(0);
    expect(verdict).toMatchObject({ ok: true, historyPriced: false });
  });

  it('a checkout quote token carries bh 1', async () => {
    // Arrange
    const { checkoutToken, verify } = await quotedBothWays();

    // Act
    const verdict = await verify(checkoutToken);

    // Assert
    expect(payloadOf(checkoutToken).bh).toBe(1);
    expect(verdict).toMatchObject({ ok: true, historyPriced: true });
  });

  it('a token without bh verifies as not history priced', async () => {
    // Arrange
    const { checkoutToken, verify } = await quotedBothWays();
    const withoutBh: Partial<QuotePayload> = { ...payloadOf(checkoutToken) };
    delete withoutBh.bh;
    const legacy = signedRaw(withoutBh, aQuoteKey('k1').secret);

    // Act
    const verdict = await verify(legacy);

    // Assert
    expect(verdict).toMatchObject({ ok: true, historyPriced: false });
    expect(verdict.ok && 'bh' in verdict.payload).toBe(false);
  });

  it('flipping bh breaks the signature', async () => {
    // Arrange
    const { publicToken, verify } = await quotedBothWays();
    const flipped = tampered(publicToken, (payload) => {
      payload.bh = 1;
    });

    // Act
    const verdict = await verify(flipped);

    // Assert
    expect(verdict).toEqual({ ok: false, reason: 'bad_signature' });
  });
});

describe('quote token verification instant and database-free check', () => {
  it('verifies at a given instant', async () => {
    // Arrange
    const { checkoutToken, verify, setNow } = await quotedBothWays();
    setNow(new Date(T0.getTime() + (QUOTE_TTL_SECONDS + 1) * SECOND_MS));
    const insideLifetime = new Date(T0.getTime() + SECOND_MS);

    // Act
    const atReceipt = await verify(checkoutToken, insideLifetime);
    const atClock = await verify(checkoutToken);

    // Assert
    expect(atReceipt).toMatchObject({ ok: true, historyPriced: true });
    expect(atClock).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuses a token checked at an invalid instant', async () => {
    // Arrange
    const { checkoutToken, verify } = await quotedBothWays();
    const corruptReceipt = new Date('not a date');

    // Act
    const verdict = await verify(checkoutToken, corruptReceipt);

    // Assert
    expect(verdict).toEqual({ ok: false, reason: 'expired' });
  });

  it('verifies a signature without the database', async () => {
    // Arrange
    const { checkoutToken, signer, kinds } = await quotedBothWays();
    const snapshots: PricingSnapshotSource = { load: throwing };
    const stores: ActiveStorePort = { activeStoreOf: throwing, isChannelOf: throwing, isOwnChannelOf: throwing };
    const offline = new PricingService({ stores, snapshots, signer, kinds, stock: NO_PROBLEMS, signals: NO_SIGNALS });
    const flipped = tampered(checkoutToken, (payload) => {
      payload.bh = 0;
    });

    // Act
    const good = offline.verifyQuoteSignature(scopeA, checkoutToken, aPhoneCart());
    const bad = offline.verifyQuoteSignature(scopeA, flipped, aPhoneCart());

    // Assert
    expect(good).toMatchObject({ ok: true, historyPriced: true });
    expect(bad).toEqual({ ok: false, reason: 'bad_signature' });
  });
});
