import { randomUUID } from 'node:crypto';
import { PricingService } from '@cod/plugin-offers';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { drainBucket, refillBucket } from './intake-holds-kit';
import { aQuotedDraft, intakeSuite, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

// The signed test requests carry key id `test` (fixtures/signed-store.plugin.ts) and, here, no buyer address.
const suite = intakeSuite(982, 'test-order-intake-signer-bucket');
const SUBMITS = 5;
const LEFT_IN_BUCKET = 2;
const held = {} as { variantId: string };

const storeA = () => suite.fixtures.a.stores[0];
const signerIpKey = (): string => `${storeA().id}:internal:test`;

beforeAll(async () => {
  held.variantId = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await refillBucket(suite.app, 'storefront-intake-ip', signerIpKey());
});

describe('a client the storefront names no address for (D3444)', () => {
  it('tampered submits that rotate their device id stop getting quotes once the signer bucket is spent', async () => {
    // Arrange
    await drainBucket(suite.app, 'storefront-intake-ip', signerIpKey(), LEFT_IN_BUCKET);
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, storeA(), { variantId: held.variantId });
    const forged = { ...draft, quoteToken: `${draft.quoteToken.slice(0, -2)}xx` };
    const quotes = vi.spyOn(suite.app.get(PricingService), 'quoteForScope');
    const statuses: number[] = [];

    // Act
    for (let sent = 0; sent < SUBMITS; sent += 1) {
      statuses.push((await submit(suite.app, storeA().id, { ...forged, deviceId: randomUUID() })).status);
    }

    // Assert
    expect(statuses).toEqual([409, 409, 403, 403, 403]);
    expect(quotes).toHaveBeenCalledTimes(LEFT_IN_BUCKET);
  });
});
