import { randomBytes } from 'node:crypto';
import { type PublicOrderDraft, publicOrderDraftSchema, toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { VerifiedQuoteToken } from '../../domain/intake';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { aDraftOf } from './order-intake-http-kit';
import { storeContext } from './order-mechanics-kit';

/**
 * Places `token` in `at.store` of `at.business` through the intake transaction itself (the storefront sends no
 * add-ons yet), for a buyer `phone` that has not ordered yet; the placed `cod_order` id.
 */
export async function placeVerifiedToken(
  app: INestApplication,
  at: {
    readonly business: BusinessFixture;
    readonly store: StoreFixture;
    readonly orderItems?: PublicOrderDraft['orderItems'];
  },
  token: VerifiedQuoteToken,
  phone: string,
): Promise<string> {
  const parsed = publicOrderDraftSchema.parse(aDraftOf({ variantId: token.lines[0]?.variantId ?? '', phone }));
  const { orderItems = token.lines.map(({ variantId, quantity }) => ({ variantId, quantity })) } = at;
  const draft = { ...parsed, orderItems };
  const { business, store } = at;
  const ctx = asOperationContext(await storeContext(app, store));
  const outcome = await app.get(IntakeTransaction).place(ctx, {
    scope: { businessId: toBusinessId(business.businessId), storeId: toStoreId(store.id) },
    quoteHash: randomBytes(32).toString('hex'),
    token,
    draft,
    channel: 'storefront',
    signals: [],
    pricedWith: { orderCount: 0, uses: new Map() },
    receivedAt: new Date(),
  });
  if (outcome.kind !== 'placed') throw new Error(`the placement ended ${outcome.kind}`);
  return outcome.codOrderId;
}
