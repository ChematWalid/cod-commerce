import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES } from '@cod/shared';
import { failureOf } from '@cod/testing';
import gql from 'graphql-tag';
import { beforeEach, describe, expect, it } from 'vitest';
import ar from '../../api/i18n/ar.json';
import en from '../../api/i18n/en.json';
import { catalogSuite, CREATE_PRODUCT, PRODUCT, type ProductResult, rawId, UPDATE_PRODUCT } from './catalog-kit';
import { CatalogReadProbePlugin } from './catalog-read-probe';
import { SoldOutKit } from './sold-out-kit';

const suite = catalogSuite(1021, {
  plugins: [RbacPlugin, CatalogReadProbePlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const stock = new SoldOutKit(suite);
const LANGUAGES = [
  ['en', en],
  ['ar', ar],
] as const;
const OTHER_SETTINGS = {
  isFragile: false,
  allowParcelOpening: true,
  soldOut: false,
  quantityRules: { enabled: false, min: 1, step: 1 },
};
const WITH_STOCK_SETTING = { ...OTHER_SETTINGS, allowOutOfStockOrders: true };
const ACTIONS = [
  ['stopCatalogSoldOutOrders', 'stop-orders', false],
  ['resumeCatalogSoldOutOrders', 'resume-orders', true],
] as const;
const actionOf = (name: string): string => `mutation ($input: CatalogSoldOutOrdersInput!) {
  ${name}(input: $input) { changed { productId allowOutOfStockOrders } notSoldOut }
}`;

const aPack = (title: string) => suite.kit.createProduct({ title, type: 'pack' });
const stockSettingOf = async ({ id }: ProductResult): Promise<boolean | null> =>
  (await suite.kit.gql<{ catalogProduct: ProductResult }>(PRODUCT, { id })).catalogProduct.settings
    .allowOutOfStockOrders;
const messageOf = (call: Promise<unknown>): Promise<string> =>
  call.then(
    () => 'accepted',
    (error: unknown) => (error as Error).message,
  );

describe('a pack has no stock setting of its own (D6729, D6747)', () => {
  beforeEach(async () => {
    await suite.kit.asOwner(suite.fixtures.a);
  });

  it.each(LANGUAGES)(
    'writing it for a pack is refused on create and update, over both APIs, in %s',
    async (languageCode, words) => {
      const pack = await aPack('Duo');
      const settings = { allowOutOfStockOrders: true };
      const created = { title: 'Refused trio', status: 'active', price: 0, type: 'pack', settings: WITH_STOCK_SETTING };
      const calling = (document: string, variables: Record<string, unknown>) =>
        messageOf(suite.kit.client.query(gql(document), variables, { languageCode }));

      const messages = [
        await calling(CREATE_PRODUCT, { input: created }),
        await calling(UPDATE_PRODUCT, { id: pack.id, input: { settings } }),
      ];
      const answers = [
        await suite.kit.rest('POST', `/catalog/products?languageCode=${languageCode}`, created),
        await suite.kit.rest('PATCH', `/catalog/products/${rawId(pack.id)}?languageCode=${languageCode}`, { settings }),
      ];

      const refusal = words.error['catalog-invalid-input'];
      for (const message of messages) expect(message).toContain(refusal);
      expect(answers.map(({ status }) => status)).toEqual([400, 400]);
      for (const { body, text } of answers) {
        expect(body).toMatchObject({ code: CATALOG_ERROR_CODES.INVALID_INPUT });
        expect(text).toContain(refusal);
      }
      expect(await stockSettingOf(pack)).toBeNull();
      expect((await stock.listOf({ q: created.title })).totalItems).toBe(0);
    },
  );

  it('reads null for a pack over both APIs, and the default for another product that does not send it', async () => {
    const pack = await aPack('Read pack');
    const shirt = await suite.kit.createProduct({ title: 'Read shirt', settings: OTHER_SETTINGS });
    await stock.save(pack, { soldOut: true, isFragile: true });

    const read = await suite.kit.rest('GET', `/catalog/products/${rawId(pack.id)}`);

    expect([await stockSettingOf(pack), await stockSettingOf(shirt)]).toEqual([null, true]);
    expect(read.body).toMatchObject({ settings: { allowOutOfStockOrders: null, soldOut: true, isFragile: true } });
  });

  it.each(ACTIONS)('%s for all leaves packs as they are, and a named pack is refused', async (name, route, allows) => {
    const pack = await aPack('Sold-out pack');
    const lamp = await suite.kit.createProduct({ title: 'Sold-out lamp' });
    for (const product of [pack, lamp]) await stock.save(product, { soldOut: true });
    await stock.save(lamp, { allowOutOfStockOrders: !allows });
    const asked = [lamp, pack].map(({ id }) => id);

    const named = await failureOf(suite.kit.gql(actionOf(name), { input: { productIds: asked } }));
    const namedOverRest = await suite.kit.rest('POST', `/catalog/sold-out-products/${route}`, {
      productIds: asked.map(rawId),
    });
    const untouched = await stockSettingOf(lamp);
    const all = await suite.kit.gql<Record<string, { changed: { productId: string }[]; notSoldOut: string[] }>>(
      actionOf(name),
      { input: {} },
    );

    expect(named.codes).toEqual([CATALOG_ERROR_CODES.INVALID_INPUT]);
    expect(namedOverRest.status).toBe(400);
    expect(untouched).toBe(!allows);
    expect(all[name]?.changed).toContainEqual({ productId: lamp.id, allowOutOfStockOrders: allows });
    expect(all[name]?.changed.map(({ productId }) => productId)).not.toContain(pack.id);
    expect(all[name]?.notSoldOut).toEqual([]);
    expect([await stockSettingOf(pack), await stockSettingOf(lamp)]).toEqual([null, allows]);
  });

  it("says nothing of another business's pack", async () => {
    const { a, b } = suite.fixtures;
    await suite.kit.asOwner(b);
    const foreign = await aPack('Foreign pack');
    await suite.kit.asOwner(a);

    const answer = await suite.kit.rest('POST', '/catalog/sold-out-products/stop-orders', {
      productIds: [rawId(foreign.id)],
    });

    expect(answer).toMatchObject({ status: 200, body: { changed: [], notSoldOut: [] } });
  });

  it('a pack switched off by hand cannot be ordered, though its products keep selling', async () => {
    const pack = await aPack('Pack by hand');
    const before = (await stock.publicProducts('keep')).get('Pack by hand');

    await stock.save(pack, { soldOut: true });

    expect(before).toMatchObject({ soldOut: false, orderable: true });
    expect((await stock.publicProducts('keep')).get('Pack by hand')).toMatchObject({ soldOut: true, orderable: false });
  });
});
