import {
  type HeldDeviceListQuery,
  type HeldDeviceRecord,
  type HeldOrderListQuery,
  type HeldOrderRecord,
  type HeldStoreCount,
  type HoldReleaseResult,
  type HoldReviewScope,
  type HoldUnavailableReason,
  type Quote,
  type QuoteRequestInput,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import { STOREFRONT_INTAKE_CHANNEL } from '../domain/constants';
import {
  HoldAlreadyHandledError,
  IntakeDraftInvalidError,
  IntakeStoreUnavailableError,
  OrderBuildRefusedError,
} from '../domain/errors';
import type { BuyerSnapshot, IntakeScope, VerifiedQuoteToken } from '../domain/intake';
import { heldOrderRecordOf } from '../domain/intake-hold-record';
import { holdableToken } from '../domain/intake-pricing';
import { intakeQuoteRequestOf } from '../domain/intake-request';
import type { AbandonedConversionPort } from '../domain/ports/abandoned-checkout-store.port';
import type { CodOrderStore } from '../domain/ports/cod-order-store.port';
import type { ReplayRewritePort } from '../domain/ports/intake-effects.port';
import type { IntakeHoldReader, IntakeHoldStore } from '../domain/ports/intake-hold-store.port';
import type { IntakePricingPort } from '../domain/ports/intake-pricing.port';
import type { SpoolStoreContextPort } from '../domain/ports/intake-spool.port';
import type { IntakeTransactionPort } from '../domain/ports/intake-transaction.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { orderClaimRef } from '../domain/replay';
import type { IntakeHoldRow } from '../domain/rows';
import { type IntakeTransaction, type PlacementOutcome, snapshotOfferIds } from './intake-transaction';

/** What the hold review reads and writes through. */
export interface HoldReviewPorts {
  readonly holds: IntakeHoldReader & IntakeHoldStore;
  readonly stores: SpoolStoreContextPort;
  readonly pricing: IntakePricingPort;
  readonly orders: CodOrderStore;
  readonly placement: Pick<IntakeTransaction, 'place'>;
  readonly transactions: IntakeTransactionPort;
  readonly abandoned: AbandonedConversionPort;
  readonly replay: ReplayRewritePort;
}

/** The hold's draft at a fresh, verified token, and the buyer history it was priced with. */
interface FreshQuote {
  readonly draft: IntakeHoldRow['draft'] & { readonly quoteToken: string };
  readonly token: VerifiedQuoteToken;
  readonly pricedWith: BuyerSnapshot;
}

const NOT_FOUND: HoldReleaseResult = { kind: 'not_found' };
const ALREADY_HANDLED: HoldReleaseResult = { kind: 'already_handled' };
const unavailable = (reason: HoldUnavailableReason): { readonly reason: HoldUnavailableReason } => ({ reason });

const refusalOf = ({ unavailableVariantIds, packProblems }: Quote): HoldUnavailableReason =>
  unavailableVariantIds.length === 0 && packProblems.some(({ reason }) => reason !== 'not-available')
    ? 'pack_changed'
    : 'cart_unavailable';

const storeScopeOf = (hold: IntakeHoldRow): IntakeScope => ({
  businessId: toBusinessId(hold.businessId),
  storeId: toStoreId(hold.storeId),
});

/**
 * The spam review of held intakes (D4500), the only way the spam plugin touches `intake_hold`: every read and write is
 * limited to the caller's business and stores, so another's hold reads as unknown. Release (D4507) re-quotes the held
 * draft on the store's own channel, verifies the fresh token and places it through the intake transaction without the
 * spam gate, deleting the hold first under its row lock: of two concurrent releases one places and one finds it gone.
 */
export class HoldReview {
  constructor(private readonly ports: HoldReviewPorts) {}

  /** A page of the scope's held submits, newest first. */
  async list(ctx: OperationContext, scope: HoldReviewScope, query: HeldOrderListQuery): Promise<HeldOrderRecord[]> {
    return (await this.ports.holds.list(ctx, scope, query)).map(heldOrderRecordOf);
  }

  /** The scope's devices with held submits, the newest hold first (By device). */
  async devices(
    ctx: OperationContext,
    scope: HoldReviewScope,
    query: HeldDeviceListQuery,
  ): Promise<HeldDeviceRecord[]> {
    const rows = await this.ports.holds.devices(ctx, scope, query);
    return rows.map((row) => ({ ...row, latest: heldOrderRecordOf(row.latest) }));
  }

  /** How many submits each of the scope's stores holds now; a store without any is left out. */
  counts(ctx: OperationContext, scope: HoldReviewScope): Promise<readonly HeldStoreCount[]> {
    return this.ports.holds.counts(ctx, scope);
  }

  /** The held submit `holdId` of the scope, or null. */
  async find(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<HeldOrderRecord | null> {
    const hold = await this.ports.holds.find(ctx, scope, holdId);
    return hold === null ? null : heldOrderRecordOf(hold);
  }

  /** Deletes the hold and turns its buyer's on-hold abandoned checkout back to abandoned (D4509); false when unknown. */
  async discard(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<boolean> {
    const hold = await this.ports.holds.find(ctx, scope, holdId);
    if (hold === null) return false;
    const store = storeScopeOf(hold);
    const buyer = { deviceId: hold.deviceId, phoneE164: hold.draft.orderClient.phone };
    return this.ports.transactions.run(ctx, store, async (tx) => {
      if (!(await this.ports.holds.delete(tx.ctx, store, hold.id))) return false;
      await this.ports.abandoned.reopen(tx.ctx, store, buyer, new Date());
      return true;
    });
  }

  /** Places the hold as a pending order at today's prices ("Not spam", D4507); the hold stays when it cannot. */
  async release(ctx: OperationContext, scope: HoldReviewScope, holdId: string): Promise<HoldReleaseResult> {
    const hold = await this.ports.holds.find(ctx, scope, holdId);
    if (hold === null) return NOT_FOUND;
    const store = storeScopeOf(hold);
    // The storefront's context of the store, as the spool replay uses: pricing verifies on the store's own channel.
    const storeCtx = await this.ports.stores.contextOf(store);
    if (storeCtx === null) return { kind: 'unavailable', reason: 'store_unavailable' };
    const fresh = await this.requote(storeCtx, store, hold);
    if ('reason' in fresh) return { kind: 'unavailable', reason: fresh.reason };
    return this.placeReleased(storeCtx, hold, fresh);
  }

  /**
   * A fresh history-priced quote of the held cart, its token verified, or why there is none. The buyer's order count
   * is read before quoting and again with the token's offers: an order placed between them would leave the quote
   * priced on a stale history, so it answers `quote_changed`.
   */
  private async requote(
    ctx: OperationContext,
    store: IntakeScope,
    hold: IntakeHoldRow,
  ): Promise<FreshQuote | { readonly reason: HoldUnavailableReason }> {
    const phone = hold.draft.orderClient.phone;
    const before = await this.ports.orders.buyerSnapshot(ctx, store, phone, []);
    const request = intakeQuoteRequestOf(hold.draft);
    const quote = await this.quoteOrReason(ctx, store, request);
    if ('reason' in quote) return quote;
    if (quote.quoteToken === null) return unavailable(refusalOf(quote));
    const verdict = await this.ports.pricing.verify(ctx, { scope: store, token: quote.quoteToken, request });
    if (!verdict.ok) return unavailable('cart_unavailable');
    if (!holdableToken(verdict.token)) return unavailable('delivery_unavailable');
    const pricedWith = await this.ports.orders.buyerSnapshot(ctx, store, phone, snapshotOfferIds(verdict.token));
    if (pricedWith.orderCount !== before.orderCount) return unavailable('quote_changed');
    return { draft: { ...hold.draft, quoteToken: quote.quoteToken }, token: verdict.token, pricedWith };
  }

  private async quoteOrReason(
    ctx: OperationContext,
    store: IntakeScope,
    request: QuoteRequestInput,
  ): Promise<Quote | { readonly reason: HoldUnavailableReason }> {
    try {
      return await this.ports.pricing.quote(ctx, store, request, 'read');
    } catch (error: unknown) {
      if (error instanceof IntakeDraftInvalidError) return unavailable('cart_unavailable');
      if (error instanceof IntakeStoreUnavailableError) return unavailable('store_unavailable');
      throw error;
    }
  }

  /**
   * The placement that deletes the hold, under the held token's hash: `cod_order` keeps that claim, so a re-submit of
   * the held token answers the order even when the replay cache misses (D3409). The fresh token is never handed out.
   */
  private async placeReleased(
    ctx: OperationContext,
    hold: IntakeHoldRow,
    fresh: FreshQuote,
  ): Promise<HoldReleaseResult> {
    let outcome: PlacementOutcome;
    try {
      outcome = await this.ports.placement.place(ctx, {
        scope: storeScopeOf(hold),
        quoteHash: hold.quoteHash,
        token: fresh.token,
        draft: fresh.draft,
        channel: STOREFRONT_INTAKE_CHANNEL,
        signals: hold.signals,
        pricedWith: fresh.pricedWith,
        receivedAt: new Date(),
        releasesHoldId: hold.id,
      });
    } catch (error: unknown) {
      if (error instanceof HoldAlreadyHandledError) return ALREADY_HANDLED;
      if (error instanceof OrderBuildRefusedError && error.stockShortfall)
        return { kind: 'unavailable', reason: 'cart_unavailable' };
      throw error;
    }
    if (outcome.kind === 'race_lost') return { kind: 'unavailable', reason: 'quote_changed' };
    if (outcome.kind === 'claimed') return ALREADY_HANDLED;
    await this.ports.replay.rewrite(hold.quoteHash, orderClaimRef(outcome.codOrderId));
    return { kind: 'released', codOrderId: outcome.codOrderId, orderNumber: outcome.orderNumber };
  }
}
