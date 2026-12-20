import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { SpamGateVerdict } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { SpamGateRegistry } from '../../infrastructure/spam-gate.registry';
import { CodOrdersKit } from './cod-orders-kit';
import { accepted, aQuotedDraft, intakeSuite, submit } from './order-intake-http-kit';
import { aVariant } from './order-mechanics-kit';

const suite = intakeSuite(996, 'test-cod-order-risk', {
  extra: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const FLAGGED: SpamGateVerdict = {
  verdict: 'accept',
  risk: { level: 'suspicious', reasons: [{ code: 'RULE', params: { ruleId: '7300000000000000001' } }] },
};
const variants = {} as { a: string; b: string };
/** What the registered gate answers the next submit. */
let nextVerdict: SpamGateVerdict = { verdict: 'accept' };

const storeA = (): StoreFixture => suite.fixtures.a.stores[0];
const storeB = (): StoreFixture => suite.fixtures.b.stores[0];

/** Places one order of the store's variant through `POST /store/orders` with the gate answering `verdict`. */
async function placeIn(business: BusinessFixture, store: StoreFixture, verdict: SpamGateVerdict): Promise<string> {
  nextVerdict = verdict;
  const variantId = store.id === storeA().id ? variants.a : variants.b;
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId });
  return accepted(await submit(suite.app, store.id, draft)).id;
}

/** The `codOrders` rows of `store` as its business's owner lists them. */
async function listedIn(business: BusinessFixture, store: StoreFixture) {
  const kit = new CodOrdersKit(suite.app, suite.environment.adminClient);
  await kit.signIn(business.owner, store);
  return (await kit.codOrders({ storeId: store.id, first: 100 })).items;
}

beforeAll(async () => {
  variants.a = await aVariant(suite.app, storeA(), 'Kaftan', 3_500);
  variants.b = await aVariant(suite.app, storeB(), 'Melhfa', 4_200);
  suite.app.get(SpamGateRegistry).register({ evaluate: () => Promise.resolve(nextVerdict) });
});

describe('a suspicious flag reaches the placed order (D4605)', () => {
  it('lists an order the gate flagged with its risk level and rule reasons', async () => {
    // Arrange
    const id = await placeIn(suite.fixtures.a, storeA(), FLAGGED);

    // Act
    const items = await listedIn(suite.fixtures.a, storeA());

    // Assert
    expect(items.find((item) => item.id === id)).toMatchObject({
      riskLevel: 'suspicious',
      riskReasons: ['RULE:7300000000000000001'],
    });
  });

  it('lists a plain accepted order with no risk', async () => {
    // Arrange
    const id = await placeIn(suite.fixtures.a, storeA(), { verdict: 'accept' });

    // Act
    const items = await listedIn(suite.fixtures.a, storeA());

    // Assert
    expect(items.find((item) => item.id === id)).toMatchObject({ riskLevel: null, riskReasons: [] });
  });

  it("never shows A's flagged order to business B", async () => {
    // Arrange
    const flaggedInA = await placeIn(suite.fixtures.a, storeA(), FLAGGED);
    const plainInB = await placeIn(suite.fixtures.b, storeB(), { verdict: 'accept' });

    // Act
    const items = await listedIn(suite.fixtures.b, storeB());

    // Assert
    expect(items.map((item) => item.id)).not.toContain(flaggedInA);
    expect(items.map(({ id, riskLevel, riskReasons }) => ({ id, riskLevel, riskReasons }))).toEqual([
      { id: plainInB, riskLevel: null, riskReasons: [] },
    ]);
  });
});
