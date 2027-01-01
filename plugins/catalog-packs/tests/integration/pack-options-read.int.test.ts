import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES, type PermissionKey } from '@cod/shared';
import { rawTestId } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { PackOptionsKit, type ShirtCapAndPack, variantOf } from './pack-options-kit';
import { packInput, packsSuite } from './packs-kit';

const suite = packsSuite({ plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });
const packs = new PackOptionsKit(suite);
const KEYS: readonly PermissionKey[] = ['catalog.products.view', 'orders.create', 'orders.items.edit'];
const OTHER_KEYS: readonly PermissionKey[] = ['orders.view', 'orders.edit', 'catalog.products.edit'];

describe('GET /catalog/packs/:variantId/options', () => {
  let goods: ShirtCapAndPack;
  let url: string;

  const read = () => suite.kit.rest('GET', url);

  beforeAll(async () => {
    goods = await packs.shirtCapAndPack();
    const components = [
      { productId: goods.shirt.id, quantity: 2 },
      { productId: goods.cap.id, quantity: 1 },
    ];
    await packs.save(goods.pack, packInput([], { components }));
    url = `/catalog/packs/${rawTestId(variantOf(await packs.fresh(goods.pack)))}/options`;
  });

  it.each(KEYS)('answers the names and choices of the pack to a member with %s alone, without a price', async (key) => {
    // Arrange
    await suite.kit.signInAsMember(suite.fixtures.a, [key]);

    // Act
    const answer = await read();

    // Assert
    const colour = (variantId: string, label: string) =>
      expect.objectContaining({ variantId: rawTestId(variantId), label, soldOut: false }) as unknown;
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      positions: [
        expect.objectContaining({
          productName: 'Shirt',
          quantity: 2,
          choices: [colour(goods.red, 'Red'), colour(goods.blue, 'Blue')],
        }),
        expect.objectContaining({ productName: 'Cap', quantity: 1, choices: [colour(variantOf(goods.cap), '')] }),
      ],
    });
    expect(answer.text).not.toMatch(/price/i);
  });

  it('refuses a member without any of the three keys', async () => {
    await suite.kit.signInAsMember(suite.fixtures.a, OTHER_KEYS);

    expect((await read()).status).toBe(403);
  });

  it('refuses a caller who is not signed in', async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    await suite.kit.client.asAnonymousUser();
    suite.kit.client.setChannelToken(suite.fixtures.a.stores[0].channelToken);

    expect((await read()).status).toBe(403);
  });

  it("finds no pack from the business's other store or from another business", async () => {
    // Arrange
    const { a, b } = suite.fixtures;

    // Act
    await suite.kit.asOwner(a, a.stores[1]);
    const otherStore = await read();
    await suite.kit.asOwner(b);
    const otherBusiness = await read();

    // Assert
    for (const answer of [otherStore, otherBusiness]) {
      expect(answer).toMatchObject({ status: 404, body: { code: CATALOG_ERROR_CODES.PRODUCT_NOT_FOUND } });
    }
  });

  it('finds nothing for a product that is no pack', async () => {
    await suite.kit.asOwner(suite.fixtures.a);

    const answer = await suite.kit.rest('GET', `/catalog/packs/${rawTestId(goods.red)}/options`);

    expect(answer.status).toBe(404);
  });
});
