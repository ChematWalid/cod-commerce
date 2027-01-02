import type { AddonPlacement, Quote, QuoteRequest, QuoteRequestInput } from '@cod/shared';
import { hasDeliveryPrice, shippingAgreed } from '../domain/agreed-delivery';
import type { BuyerHistoryMode } from '../domain/buyer-history-mode';
import type { PricingCart } from '../domain/cart';
import { MS_PER_SECOND } from '../domain/constants';
import type { OfferKindRegistry } from '../domain/engine/kind-registry';
import { mergeLines } from '../domain/engine/merge-lines';
import { asNewBuyer } from '../domain/engine/new-buyer';
import { type OrderRelease, type OrderUsage, releaseOrderUsage } from '../domain/engine/order-usage';
import { priceCart } from '../domain/engine/pipeline';
import type { PricedQuote } from '../domain/engine/priced-quote';
import { NoActiveStoreError } from '../domain/errors';
import { NOTHING_HELD } from '../domain/kept-lines';
import type { AcceptedContents } from '../domain/pack-contents';
import type { ActiveStorePort } from '../domain/ports/active-store.port';
import type { LineStockPort } from '../domain/ports/line-stock.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PricingSignalsPort } from '../domain/ports/pricing-signals.port';
import type { PricingSnapshotSource } from '../domain/ports/pricing-snapshot-source.port';
import type { StoreScope } from '../domain/store-scope';
import type { QuoteVerification } from '../domain/token/quote-token';
import { type Evaluation, NO_AGREED_DELIVERY } from './cart-evaluation';
import { lineProblemsOf, refusedLinesOf } from './line-problems';
import { type AnsweredCart, packLineAnswersOf } from './pack-line-answers';
import type { RepriceInput, RepriceResult } from './order-change';
import { parseOrderUsage, parseStoredTotal } from './order-usage.schema';
import {
  deliveryOf,
  type EvaluatedCart,
  hasPriceToday,
  orderFieldsOf,
  publicQuoteOf,
  unsignedQuoteOf,
} from './quote-projection';
import { parseRequest, tokenCartOf } from './quoted-request';
import type { QuoteSigner } from './quote-signer';
import { assertOnChannelOf } from './store-channel';

/** What the pricing use case is built from. */
export interface PricingServiceDeps {
  readonly stores: ActiveStorePort;
  /** The snapshot each cart is priced from (D2424): the store loader, or a cache in front of it. */
  readonly snapshots: PricingSnapshotSource;
  readonly signer: QuoteSigner;
  readonly kinds: OfferKindRegistry;
  readonly stock: LineStockPort;
  readonly signals: PricingSignalsPort;
}

/**
 * Options of the trusted scoped quote, never fields of the public quote request (D2506): the placement whose add-ons
 * the quote may price. Checkout and the public quote use `order_form`; the post-order add-on use case `thank_you`.
 */
export interface ScopedQuoteOptions {
  readonly addonPlacement: AddonPlacement;
  /**
   * The uses of the existing order whose own cart is quoted (the post-order add-on, D2542): given back with the
   * order's own buyer, as re-pricing does (D2427), so the order does not count against itself. Omitted for a new cart.
   */
  readonly orderUsage?: OrderUsage;
  /**
   * `read` (the default) prices with the phone's order count and per-buyer uses; `assume_new_buyer` reads neither and
   * prices a phone as a buyer with no order and no use, so the answer is the same for every phone (D3317).
   */
  readonly buyerHistory?: BuyerHistoryMode;
  readonly acceptedContents?: readonly AcceptedContents[];
  readonly stockCheck: 'checked' | 'ignored';
  readonly packLines?: PackLinesTold;
}

export type PackLinesTold = 'all' | 'refused';

export type { BuyerHistoryMode } from '../domain/buyer-history-mode';

/** Options of a token check: the instant to check it at, when not the clock's (the spool replay, D3424). */
export interface QuoteVerifyOptions {
  readonly at?: Date;
}

export const STAFF_QUOTE_OPTIONS: ScopedQuoteOptions = { addonPlacement: 'order_form', stockCheck: 'ignored' };

/**
 * The options of a quote anyone may ask for a phone (the storefront's public cart quote, D3317): the order-form add-ons
 * and no buyer history, so the price never tells whether a phone ordered. Order intake re-prices with the history.
 */
export const PUBLIC_QUOTE_OPTIONS: ScopedQuoteOptions = {
  addonPlacement: 'order_form',
  buyerHistory: 'assume_new_buyer',
  stockCheck: 'checked',
};

/** What a scoped quote gives back: an existing order's own uses, with its own buyer (the cart is the order's). */
function releaseOf({ orderUsage }: ScopedQuoteOptions): OrderRelease | null {
  if (orderUsage === undefined) return null;
  return { ...parseOrderUsage(orderUsage), ownBuyer: true };
}

/** The engine's pricing of a cart and the quote the buyer gets. */
interface PricedCart {
  readonly priced: PricedQuote;
  readonly quote: Quote;
}

const quoteOfChange = ({ priced, refusedLines }: EvaluatedCart): Quote => unsignedQuoteOf(priced, refusedLines);

/**
 * Prices carts of a store into signed quotes, verifies quote tokens and prices order changes (ADR 0004, D2408). Each
 * `…ForScope` method takes the store from its caller and refuses a context that is not on the store's own channel;
 * `repriceOrder` takes it from the tenant the guard resolved. No HTTP here: P3.S3 and P2.S5 wrap it.
 *
 * The request's `channel` (D2420) is asserted by the caller, not derived from `ctx`: offer eligibility by channel is
 * only as trustworthy as the wrapper that sets it. Each API surface must overwrite the body's `channel` with its own
 * (a storefront route always sends `storefront`), or a buyer could claim `dashboard` and unlock staff-only offers.
 */
export class PricingService {
  constructor(private readonly deps: PricingServiceDeps) {}

  /**
   * The quote of `request` in `scope` (D2425: without a token when a line has a problem), pricing the add-ons of
   * `options.addonPlacement` (D2506).
   *
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s channel.
   * @throws {@link InvalidQuoteRequestError} when the request breaks its schema.
   * @throws {@link PricingTotalTooLargeError} when the total leaves the money range.
   */
  async quoteForScope(
    ctx: OperationContext,
    scope: StoreScope,
    request: QuoteRequestInput,
    options: ScopedQuoteOptions,
  ): Promise<Quote> {
    await this.assertChannel(ctx, scope);
    const knowsBuyer = Boolean(request.phone) && options.buyerHistory !== 'assume_new_buyer';
    const measured = this.deps.signals.quoteStarted(knowsBuyer);
    let quote: Quote | undefined;
    try {
      ({ quote } = await this.price(ctx, scope, request, options));
      return quote;
    } finally {
      measured(quote);
    }
  }

  /**
   * The verdict on `token` for `cart` in `scope`: the cart hash is recomputed from the submitted cart (merged,
   * normalised, with the keyed phone only when the token's `p` is 1), at `options.at` when given. `historyPriced` says
   * whether the token read the buyer's history (D3403).
   *
   * @throws {@link NoActiveStoreError} when `ctx` is not on `scope`'s channel.
   * @throws {@link InvalidQuoteRequestError} when the cart breaks the request schema.
   */
  // eslint-disable-next-line max-params -- a trailing options bag on the existing four-argument contract (D3430)
  async verifyQuoteForScope(
    ctx: OperationContext,
    scope: StoreScope,
    token: string,
    cart: QuoteRequestInput,
    options: QuoteVerifyOptions = {},
  ): Promise<QuoteVerification> {
    await this.assertChannel(ctx, scope);
    return this.verifyQuoteSignature(scope, token, cart, options.at);
  }

  /**
   * The signer's verdict alone on `token` for `cart` in `scope`, at `at` when given: no channel check and no database
   * read, so it still answers while Postgres is down (the spool's pre-check, D3424). Its caller must already trust
   * `scope` (the guard resolved it); a live submit uses {@link verifyQuoteForScope}.
   *
   * @throws {@link InvalidQuoteRequestError} when the cart breaks the request schema.
   */
  verifyQuoteSignature(scope: StoreScope, token: string, cart: QuoteRequestInput, at?: Date): QuoteVerification {
    return this.deps.signer.verify(scope, token, tokenCartOf(parseRequest(cart)), at);
  }

  /**
   * The order change priced in the request's active store; writes nothing. `available: false` (no delta, no order
   * fields) when the changed cart has a refused line. @throws {@link NoActiveStoreError}.
   */
  async repriceOrder(ctx: OperationContext, input: RepriceInput): Promise<RepriceResult> {
    return this.reprice(ctx, await this.activeStore(ctx), input);
  }

  /** The order change priced in `scope`; writes nothing. @throws {@link NoActiveStoreError} off its channel. */
  async repriceOrderForScope(ctx: OperationContext, scope: StoreScope, input: RepriceInput): Promise<RepriceResult> {
    await this.assertChannel(ctx, scope);
    return this.reprice(ctx, scope, input);
  }

  private async reprice(ctx: OperationContext, scope: StoreScope, input: RepriceInput): Promise<RepriceResult> {
    const { acceptedContents, held = NOTHING_HELD, agreedDelivery = NO_AGREED_DELIVERY } = input;
    const usage = parseOrderUsage(input.orderUsage);
    const storedTotal = parseStoredTotal(input.storedTotal);
    const current = parseRequest(input.current);
    const next = parseRequest(input.next);
    const ownBuyer = (next.phone ?? null) === (current.phone ?? null);
    const before = await this.evaluate(ctx, scope, current, {
      options: STAFF_QUOTE_OPTIONS,
      release: { ...usage, ownBuyer: true },
      contents: 'history',
      held: NOTHING_HELD,
      delivery: agreedDelivery.current,
    });
    const after = await this.evaluate(ctx, scope, next, {
      options: { ...STAFF_QUOTE_OPTIONS, acceptedContents },
      release: { ...usage, ownBuyer },
      contents: 'checked',
      held,
      delivery: agreedDelivery.next,
    });
    this.tellPackLines(scope, { lines: next.lines, packs: after.packs, problems: after.refusedLines }, 'refused');
    const [beforeQuote, afterQuote] = [quoteOfChange(before), quoteOfChange(after)];
    const { refusedLines: lineProblems } = after;
    if (lineProblems.length > 0) return { available: false, before: beforeQuote, after: afterQuote, lineProblems };
    return {
      available: true,
      before: beforeQuote,
      after: afterQuote,
      delta: afterQuote.total - storedTotal,
      drift: hasPriceToday(before) ? beforeQuote.total - storedTotal : null,
      hasDeliveryPrice: hasDeliveryPrice(deliveryOf(before), deliveryOf(after), agreedDelivery.next),
      orderFields: orderFieldsOf(after),
    };
  }

  /** Parse → price → sign when no line has a problem (D2412, D2425). */
  private async price(
    ctx: OperationContext,
    scope: StoreScope,
    raw: QuoteRequestInput,
    options: ScopedQuoteOptions,
  ): Promise<PricedCart> {
    const request = parseRequest(raw);
    const evaluated = await this.evaluate(ctx, scope, request, {
      options,
      release: releaseOf(options),
      contents: 'checked',
      held: NOTHING_HELD,
      delivery: null,
    });
    const { priced } = evaluated;
    const problems = await lineProblemsOf(ctx, scope, evaluated, {
      lines: request.lines,
      stock: this.deps.stock,
      stockCheck: options.stockCheck,
    });
    this.tellPackLines(scope, { lines: request.lines, packs: evaluated.packs, problems }, options.packLines);
    if (problems.length > 0) return { priced, quote: unsignedQuoteOf(priced, problems) };
    const signed = this.deps.signer.sign(scope, priced, tokenCartOf(request), options.buyerHistory ?? 'read');
    const expiresAt = new Date(signed.expiresAt * MS_PER_SECOND).toISOString();
    return { priced, quote: { ...publicQuoteOf(priced), quoteToken: signed.token, expiresAt } };
  }

  /** Merge lines → load the snapshot (with an order's own uses given back when re-pricing it, D2427) → price. */
  private async evaluate(
    ctx: OperationContext,
    scope: StoreScope,
    request: QuoteRequest,
    { options, release, contents, held, delivery }: Evaluation,
  ): Promise<EvaluatedCart> {
    const destination = request.destination ?? null;
    const phone = request.phone ?? null;
    const buyer = phone === null ? null : { phone };
    const newBuyer = buyer !== null && options.buyerHistory === 'assume_new_buyer';
    const codes = request.codes ?? [];
    const { addons } = request;
    const lines = mergeLines(request.lines);
    const historyOf = newBuyer ? null : buyer;
    const acceptedContents = options.acceptedContents ?? [];
    const loaded = await this.deps.snapshots.load(ctx, scope, {
      ...{ lines, destination, buyer: historyOf, codes, addons, acceptedContents, held },
    });
    const cart: PricingCart = {
      ...{ channel: request.channel, lines: loaded.lines, destination, buyer, codes },
      ...{ addons: loaded.addons, addonPlacement: options.addonPlacement },
    };
    const read = newBuyer ? asNewBuyer(loaded.snapshot) : loaded.snapshot;
    const released = release === null ? read : releaseOrderUsage(read, release);
    const snapshot = { ...released, shipping: shippingAgreed(released.shipping, delivery) };
    const priced = priceCart({ registry: this.deps.kinds, snapshot, cart });
    const refusedLines = refusedLinesOf(request, loaded, { contents, accepted: acceptedContents, held });
    return {
      ...{ priced, refusedLines, packs: loaded.packs, buyerOrdersBefore: snapshot.buyerOrderCount },
      isDeliveryFeeUnknown: snapshot.shipping.isFeeUnknown === true,
    };
  }

  private tellPackLines(scope: StoreScope, cart: AnsweredCart, told: PackLinesTold | undefined): void {
    if (told === undefined) return;
    const answers = packLineAnswersOf(cart);
    this.deps.signals.packLinesPriced(
      scope,
      told === 'all' ? answers : answers.filter(({ outcome }) => outcome !== 'ok'),
    );
  }

  private async activeStore(ctx: OperationContext): Promise<StoreScope> {
    const scope = await this.deps.stores.activeStoreOf(ctx);
    if (scope === undefined) throw new NoActiveStoreError();
    return scope;
  }

  private assertChannel(ctx: OperationContext, scope: StoreScope): Promise<void> {
    return assertOnChannelOf(this.deps.stores, ctx, scope);
  }
}
