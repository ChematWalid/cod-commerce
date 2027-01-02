import { randomUUID } from 'node:crypto';
import { INTAKE_API_ROUTES, type SentCartLine } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { intakeSuite, signedPost, sql } from './order-intake-http-kit';
import { aVariant, stopOrdersOf } from './order-mechanics-kit';
import { aPackOfShirts, packLines } from './pack-goods-kit';

/*
 * #340: `POST /store/abandoned-checkouts` keeps only the variants the signed store's own channel sells, so a forged
 * body can never store another business's variant id for a later re-price or name lookup to resolve (D3422).
 */

const suite = intakeSuite(989, 'test-abandoned-variant-isolation');
const held = {} as { a: string; b: string };

interface StoredItems {
  readonly storeId: string;
  readonly items: readonly SentCartLine[];
}

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** The two directions of the cell: the store that signs the send, its own variant, and the other store's. */
const DIRECTIONS = [
  ['A naming B', () => ({ signed: storeA(), own: held.a, foreign: held.b })],
  ['B naming A', () => ({ signed: storeB(), own: held.b, foreign: held.a })],
] as const;

/** A valid form of `variantIds`, one unit each, from a new device; answers the device id with the answer. */
const sendItems = (store: StoreFixture, variantIds: readonly string[]) =>
  sendLines(
    store,
    variantIds.map((variantId) => ({ variantId, quantity: 1 })),
  );

async function sendLines(store: StoreFixture, orderItems: readonly SentCartLine[]) {
  const deviceId = randomUUID();
  const body = {
    deviceId,
    stopdesk: false,
    orderClient: { name: 'Amina Buyer', phone: '0555123456', provinceCode: '16', townOns: '1601' },
    orderItems,
  };
  const answer = await signedPost(suite.app, { path: INTAKE_API_ROUTES.abandoned, storeId: store.id, body });
  return { deviceId, answer };
}

const storedOf = (deviceId: string): Promise<StoredItems[]> =>
  sql<StoredItems>(
    suite.app,
    `SELECT "storeId"::text AS "storeId", items FROM abandoned_checkout WHERE "deviceId" = $1`,
    [deviceId],
  );

beforeAll(async () => {
  held.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  held.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
});

describe('abandoned checkout items stay in the signed store (#340)', () => {
  it.each(DIRECTIONS)('%s: stores its own variant and drops the other store’s', async (_case, direction) => {
    // Arrange
    const { signed, own, foreign } = direction();

    // Act
    const { deviceId, answer } = await sendItems(signed, [own, foreign]);

    // Assert
    expect(answer).toEqual({ status: 200, body: { status: 'abandoned' } });
    expect(await storedOf(deviceId)).toEqual([{ storeId: signed.id, items: [{ variantId: own, quantity: 1 }] }]);
  });

  it.each(DIRECTIONS)('%s alone: answers as usual and stores no row', async (_case, direction) => {
    // Arrange
    const { signed, foreign } = direction();

    // Act
    const { deviceId, answer } = await sendItems(signed, [foreign]);

    // Assert
    expect(answer).toEqual({ status: 200, body: { status: 'abandoned' } });
    expect(await storedOf(deviceId)).toEqual([]);
  });

  it('drops an id no store holds', async () => {
    // Act
    const { deviceId } = await sendItems(storeA(), [held.a, '987654321']);

    // Assert
    expect((await storedOf(deviceId))[0]?.items).toEqual([{ variantId: held.a, quantity: 1 }]);
  });

  it('keeps what is in a pack, and drops contents that name another business’s variant', async () => {
    // Arrange
    const { pack, red } = await aPackOfShirts(suite, storeA(), 'Abandoned');
    const [own, forged] = [packLines(pack, red), packLines(pack, held.b)];

    // Act
    const sent = [await sendLines(storeA(), own), await sendLines(storeA(), forged)];

    // Assert
    const stored = await Promise.all(sent.map(({ deviceId }) => storedOf(deviceId)));
    expect(stored.map(([row]) => row?.items)).toEqual([own, [{ variantId: pack, quantity: 1 }]]);
  });
  it('keeps the colour a buyer chose when it is sold out', async () => {
    const { pack, red } = await aPackOfShirts(suite, storeA(), 'Abandoned and sold out');
    await stopOrdersOf(suite.app, { business: suite.fixtures.a, store: storeA() }, red, true);

    const { deviceId } = await sendLines(storeA(), packLines(pack, red));

    expect(await storedOf(deviceId)).toEqual([{ storeId: storeA().id, items: packLines(pack, red) }]);
  });

  it('keeps the buyer of a pack that cannot be packed, without its contents', async () => {
    const { pack, red } = await aPackOfShirts(suite, storeA(), 'Abandoned and stale');
    await sql(suite.app, 'DELETE FROM catalog_pack_option WHERE "packVariantId" = $1', [pack]);

    const { deviceId } = await sendLines(storeA(), packLines(pack, red));

    expect(await storedOf(deviceId)).toEqual([{ storeId: storeA().id, items: [{ variantId: pack, quantity: 1 }] }]);
  });
});
