import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { PRICING_ERROR_CODES } from '@cod/shared';
import { failureOf } from '@cod/testing';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PricingService } from '../../application/pricing.service';
import { offersApiSuite } from './offers-api-kit';
import { aRequestFor, aVariantIn, scopeOf, storeContext } from './offers-kit';

/** One snowflake worker id per offers integration file (D2433, D2525). */
const SNOWFLAKE_WORKER_ID = 938;

const suite = offersApiSuite(SNOWFLAKE_WORKER_ID, { plugins: [RbacPlugin], partitionedSchemas: [ACTIVITY_LOG_SCHEMA] });

interface Target {
  readonly role: string;
  readonly refType: string;
  readonly refId: string;
}

const ID = '{ id }';
const CREATE = `mutation ($input: CreateOfferInput!) { createOffer(input: $input) ${ID} }`;
const UPDATE = `mutation ($id: String!, $input: UpdateOfferInput!) { updateOffer(id: $id, input: $input) ${ID} }`;
const moveOf = (name: string): string => `mutation ($id: String!) { ${name}(id: $id) ${ID} }`;

const offering = (...targets: readonly Target[]) => ({
  kind: 'addon',
  title: 'Add a scarf',
  config: {
    condition: targets.some(({ role }) => role === 'buy') ? 'targets' : 'any_order',
    price: { mode: 'fixed', value: 1_200 },
    maxPiecesPerOrder: 1,
    placement: 'order_form',
  },
  targets,
});

describe('a pack as an add-on over REST and GraphQL (D6718)', () => {
  const store = () => suite.fixtures.a.stores[0];
  const refs = {} as { plain: Target; packVariant: Target; packProduct: Target; packProductId: string };
  const typeOfPack = (type: string) =>
    suite.kit.query('UPDATE product SET "customFieldsType" = $1 WHERE id = $2', [type, refs.packProductId]);
  const namings = () => [refs.packProduct, refs.packVariant];

  const created = async (...targets: readonly Target[]): Promise<string> => {
    const { createOffer } = await suite.kit.gql<{ createOffer: { id: string } }>(CREATE, {
      input: offering(...targets),
    });
    return createOffer.id;
  };

  const expectRefused = async (rest: Parameters<typeof suite.kit.rest>, document: string, variables: object) => {
    const code = PRICING_ERROR_CODES.ADDON_PACK_UNSUPPORTED;
    expect(await suite.kit.rest(...rest)).toMatchObject({
      status: 422,
      body: { code, message: "A pack can't be an add-on yet. Choose a product instead." },
    });
    expect((await failureOf(suite.kit.gql(document, { ...variables }))).codes).toEqual([code]);
  };

  beforeAll(async () => {
    const [plain, pack] = [await aVariantIn(suite.server, store()), await aVariantIn(suite.server, store())];
    refs.plain = { role: 'addon', refType: 'variant', refId: plain.variantId };
    refs.packVariant = { role: 'addon', refType: 'variant', refId: pack.variantId };
    refs.packProduct = { role: 'addon', refType: 'product', refId: pack.productId };
    refs.packProductId = pack.productId;
  });

  beforeEach(async () => {
    await suite.kit.asOwner(suite.fixtures.a, store());
    await typeOfPack('physical');
  });

  it('is refused on create and edit, by product and by variant', async () => {
    // Arrange
    const plain = await created(refs.plain);
    await typeOfPack('pack');

    // Act and assert
    for (const target of namings()) {
      const input = offering(refs.plain, target);
      const { targets } = input;
      await expectRefused(['POST', '/offers', input], CREATE, { input });
      await expectRefused(['PATCH', `/offers/${plain}`, { targets }], UPDATE, { id: plain, input: { targets } });
    }
  });

  it('is refused on publish, resume and duplicate of an offer saved before', async () => {
    // Arrange
    const offers: { draft: string; paused: string }[] = [];
    for (const target of namings()) {
      const [draft, paused] = [await created(target), await created(target)];
      await suite.kit.gql(moveOf('publishOffer'), { id: paused });
      await suite.kit.gql(moveOf('pauseOffer'), { id: paused });
      offers.push({ draft, paused });
    }
    await typeOfPack('pack');

    // Act and assert
    for (const { draft, paused } of offers) {
      await expectRefused(['POST', `/offers/${draft}/publish`], moveOf('publishOffer'), { id: draft });
      await expectRefused(['POST', `/offers/${paused}/resume`], moveOf('resumeOffer'), { id: paused });
      await expectRefused(['POST', `/offers/${draft}/duplicate`], moveOf('duplicateOffer'), { id: draft });
    }
  });

  it('is refused with its own reason in an offer saved before, which keeps its other add-ons', async () => {
    // Arrange
    const offerId = await created(refs.plain, refs.packVariant);
    await suite.kit.gql(moveOf('publishOffer'), { id: offerId });
    const bought = await aVariantIn(suite.server, store());
    await typeOfPack('pack');
    const [plain, pack] = [refs.plain.refId, refs.packVariant.refId];
    const addons = [pack, plain].map((variantId) => ({ offerId, variantId, quantity: 1 }));

    // Act
    const quote = await suite.server.app
      .get(PricingService)
      .quoteForScope(
        await storeContext(suite.server, store()),
        scopeOf(suite.fixtures.a, store()),
        aRequestFor(bought.variantId, 1, { addons }),
      );

    // Assert
    expect(quote).toMatchObject({
      available: true,
      packProblems: [],
      rejectedAddons: [{ offerId, variantId: pack, reason: 'pack_unsupported' }],
    });
    expect(quote.quoteToken).not.toBeNull();
    expect(quote.lines.map(({ variantId, addonOf }) => [variantId, addonOf])).toEqual([
      [bought.variantId, undefined],
      [plain, offerId],
    ]);
  });

  it('may still be what the buyer must buy', async () => {
    // Arrange
    await typeOfPack('pack');

    // Act
    const answer = await suite.kit.rest('POST', '/offers', offering(refs.plain, { ...refs.packProduct, role: 'buy' }));

    // Assert
    expect(answer.status).toBe(201);
  });
});
