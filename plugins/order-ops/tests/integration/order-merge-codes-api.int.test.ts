import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(966, 'test-order-merge-codes-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];

interface CodedVariant {
  readonly variantId: string;
  readonly code: string;
  readonly offerId: string;
}

/** Six single-variant code offers that stack. */
async function sixCodedVariants(): Promise<CodedVariant[]> {
  const scope = { businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) };
  const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
  const offers = suite.app.get(OfferAdminService);
  const coded: CodedVariant[] = [];
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const code = `MERGE${String(n)}`;
    const variantId = await aTrackedVariant(suite.app, store(), `Merge coded ${String(n)}`, {
      listPrice: 2_000,
      stockOnHand: 10,
    });
    const draft = await offers.createDraft(ctx, scope, {
      kind: 'product_discount',
      title: code,
      config: { valueType: 'percent', value: 5, appliesTo: 'targets' },
      targets: [{ refType: 'variant', refId: variantId }],
      combinesWith: { product: true },
      method: 'codes',
    });
    await offers.publish(ctx, scope, draft.id);
    await suite.app.get(OfferCodesService).add(ctx, scope, draft.id, [{ code, usageLimit: 5 }]);
    coded.push({ variantId, code, offerId: draft.id });
  }
  return coded;
}

/** Places one unit of each of `variantIds` with `codes`, always for the same buyer. */
async function placeCoded(variantIds: readonly string[], codes: readonly string[]): Promise<string> {
  const orderItems = variantIds.map((variantId) => ({ variantId, quantity: 1 }));
  const spec = { variantId: variantIds[0] ?? '', phone: '0555700013', extra: { orderItems, codes: [...codes] } };
  const { draft } = await aQuotedDraft(suite.app, a(), store(), spec);
  const answer = await submit(suite.app, store().id, draft);
  if (answer.status !== 201) throw new Error(`placement answered ${String(answer.status)}`);
  return accepted(answer).id;
}

const usesOfCodes = async (): Promise<number[]> => {
  const rows = await kit
    .http()
    .sql<{ n: number }>(`SELECT "usageCount" AS n FROM offers_code WHERE code LIKE 'MERGE%' ORDER BY code`);
  return rows.map((row) => row.n);
};

describe('merging two orders that hold more than five codes (D4802, issue 620)', () => {
  it("keeps the older order's five codes and gives the newer order's code use back", async () => {
    // Arrange: the older order holds five codes; the newer one shares its first variant and holds the sixth code.
    const coded = await sixCodedVariants();
    const five = coded.slice(0, 5);
    const sixth = coded.slice(5);
    const older = await placeCoded(
      five.map((entry) => entry.variantId),
      five.map((entry) => entry.code),
    );
    const newer = await placeCoded(
      [...five.slice(0, 1), ...sixth].map((entry) => entry.variantId),
      sixth.map((entry) => entry.code),
    );
    await kit.http().asOwner(a());
    expect(await usesOfCodes()).toEqual([1, 1, 1, 1, 1, 1]);

    // Act
    const answer = await kit.http().rest('POST', `/orders/${newer}/merge`);

    // Assert
    expect(answer.status).toBe(200);
    expect(await usesOfCodes()).toEqual([1, 1, 1, 1, 1, 0]);
    const kept = (await kit.rowOf(older)) as unknown as { itemCount: number; offerIds: string[] };
    expect(kept.itemCount).toBe(7);
    expect([...kept.offerIds].sort()).toEqual(five.map((entry) => entry.offerId).sort());
  });
});
