import { STAFF_QUOTE_OPTIONS } from '../../application/pricing.service';
import { describe, expect, it } from 'vitest';
import type { QuotePayload } from '../../domain/token/quote-token';
import { scopeA } from '../support/offer-records';
import { aRequest, setUpPricing } from '../support/pricing-service';
import { aQuoteKey } from '../support/quote-keys';
import { payloadOf, signedRaw, tampered } from '../support/quote-token';

/** Home delivery to Algiers the fee table prices at 500. */
const RESOLVED = { resolved: true, baseFee: 500, overweightFee: 0, speed: null } as const;

/** The pricing service, with the fee table answering resolved when `resolved` is true, else the default unresolved. */
async function quoted(resolved: boolean) {
  const pricing = setUpPricing();
  if (resolved) pricing.shipping.register({ quote: () => Promise.resolve(RESOLVED) });
  const ctx = pricing.stores.contextOf(scopeA);
  const quote = await pricing.service.quoteForScope(ctx, scopeA, aRequest(), STAFF_QUOTE_OPTIONS);
  const verify = (token: string) => pricing.service.verifyQuoteForScope(ctx, scopeA, token, aRequest());
  return { token: quote.quoteToken ?? '', verify };
}

describe('quote token delivery-resolved claim (#358)', () => {
  it('a quote whose delivery resolved carries dr 1 and verifies as delivery resolved', async () => {
    // Arrange
    const { token, verify } = await quoted(true);

    // Act
    const verdict = await verify(token);

    // Assert
    expect(payloadOf(token).dr).toBe(1);
    expect(verdict).toMatchObject({ ok: true, delivery: 'resolved' });
  });

  it('a quote whose delivery did not resolve is still signed, with dr 0', async () => {
    // Arrange
    const { token, verify } = await quoted(false);

    // Act
    const verdict = await verify(token);

    // Assert
    expect(payloadOf(token)).toMatchObject({ dr: 0, sh: 0 });
    expect(verdict).toMatchObject({ ok: true, delivery: 'unresolved' });
  });

  it('a token without dr verifies as delivery unsigned', async () => {
    // Arrange
    const { token, verify } = await quoted(true);
    const withoutDr: Partial<QuotePayload> = { ...payloadOf(token) };
    delete withoutDr.dr;
    const legacy = signedRaw(withoutDr, aQuoteKey('k1').secret);

    // Act
    const verdict = await verify(legacy);

    // Assert
    expect(verdict).toMatchObject({ ok: true, delivery: 'unsigned' });
  });

  it('flipping dr breaks the signature', async () => {
    // Arrange
    const { token, verify } = await quoted(false);
    const flipped = tampered(token, (payload) => {
      payload.dr = 1;
    });

    // Act
    const verdict = await verify(flipped);

    // Assert
    expect(verdict).toEqual({ ok: false, reason: 'bad_signature' });
  });
});
