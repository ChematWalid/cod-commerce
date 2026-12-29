import {
  asOperationContext as asOffersContext,
  PricingService,
  PUBLIC_QUOTE_OPTIONS,
  type QuoteDeliveryClaim,
  type QuotePayload,
  type QuoteVerification,
  type ScopedQuoteOptions,
  contentsHeldBy,
  STAFF_QUOTE_OPTIONS,
} from '@cod/plugin-offers';
import { DomainError, PRICING_ERROR_CODES, type Quote, type QuoteRequestInput } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { IntakeDraftInvalidError, IntakeStoreUnavailableError } from '../domain/errors';
import type { IntakeScope, TokenAddonLine, TokenCartLine, TokenVerdict, VerifiedQuoteToken } from '../domain/intake';
import type { IntakePricingMode, IntakePricingPort, TokenCheck } from '../domain/ports/intake-pricing.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { OtelIntakeFlowMeter } from './intake-flow.signals';

/** The order-intake error each offers error code becomes: `api/` maps order-intake errors only. */
const ERROR_OF_CODE: Readonly<Record<string, () => Error>> = {
  [PRICING_ERROR_CODES.INVALID_REQUEST]: () => new IntakeDraftInvalidError(),
  [PRICING_ERROR_CODES.NO_ACTIVE_STORE]: () => new IntakeStoreUnavailableError(),
};

/** `error` as an order-intake error when the engine threw a known refusal, else as it is. */
function translated(error: unknown): unknown {
  if (!(error instanceof DomainError)) return error;
  return ERROR_OF_CODE[error.code]?.() ?? error;
}

async function translating<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    throw translated(error);
  }
}

/** Checkout's options read the buyer's history (`bh:1`); the public ones price every phone as new (`bh:0`, D3317). */
const OPTIONS_OF_MODE: Readonly<Record<IntakePricingMode, (request: QuoteRequestInput) => ScopedQuoteOptions>> = {
  read: () => ({ addonPlacement: 'order_form', buyerHistory: 'read', stockCheck: 'checked', packLines: 'refused' }),
  assume_new_buyer: () => PUBLIC_QUOTE_OPTIONS,
  capture: () => ({ ...PUBLIC_QUOTE_OPTIONS, stockCheck: 'ignored' }),
  staff: () => ({ ...STAFF_QUOTE_OPTIONS, packLines: 'all' }),
  staff_order: () => ({ ...STAFF_QUOTE_OPTIONS, packLines: 'refused' }),
  release_hold: ({ lines }) => ({
    ...STAFF_QUOTE_OPTIONS,
    packLines: 'refused',
    acceptedContents: contentsHeldBy(lines),
  }),
};

type PayloadLine = QuotePayload['l'][number];
type PayloadAddon = QuotePayload['a'][number];

/** A cart line `l[]` with its list price, and on a gift line the offer that gifted it (`g`, D2504). */
const cartLineOf = (line: PayloadLine): TokenCartLine => ({
  variantId: line.variantId,
  quantity: line.qty,
  unitPrice: line.unitPrice,
  originalPrice: line.originalPrice,
  offerIds: [...line.offerIds],
  ...(line.g === undefined ? {} : { giftOfferId: line.g }),
});

/** An add-on line `a[]` with its add-on offer and the cart variant it rides with (D2506). */
const addonLineOf = (addon: PayloadAddon): TokenAddonLine => ({
  variantId: addon.variantId,
  quantity: addon.qty,
  unitPrice: addon.unitPrice,
  offerIds: [addon.offerId],
  addon: { offerId: addon.offerId, parentVariantId: addon.parentVariantId },
});

/** What the token commits to, from its signed payload (ADR 0004): `l`, `a`, `sh`, `d`, `o`, `t`, `bh` and `dr`. */
function tokenOf(payload: QuotePayload, historyPriced: boolean, delivery: QuoteDeliveryClaim): VerifiedQuoteToken {
  return {
    total: payload.t,
    shipping: payload.sh,
    lines: payload.l.map(cartLineOf),
    addons: payload.a.map(addonLineOf),
    discounts: payload.d.map(({ offerId, amount, code }) => ({
      offerId,
      amount,
      ...(code === undefined ? {} : { code }),
    })),
    applied: payload.o.map(({ offerId, code }) => ({ offerId, ...(code === undefined ? {} : { code }) })),
    historyPriced,
    delivery,
  };
}

const verdictOf = (verification: QuoteVerification): TokenVerdict =>
  verification.ok
    ? { ok: true, token: tokenOf(verification.payload, verification.historyPriced, verification.delivery) }
    : { ok: false };

/**
 * {@link IntakePricingPort} over the offers' `PricingService` (ADR 0004, D3404). The store is always the signed one;
 * the offers' errors become order-intake errors here.
 */
@Injectable()
export class OffersIntakePricing implements IntakePricingPort {
  constructor(
    private readonly pricing: PricingService,
    private readonly flow: OtelIntakeFlowMeter,
  ) {}

  verify(ctx: OperationContext, { scope, token, request, at }: TokenCheck): Promise<TokenVerdict> {
    return translating(async () => {
      const verification = await this.pricing.verifyQuoteForScope(
        asOffersContext(ctx),
        scope,
        token,
        request,
        at === undefined ? {} : { at },
      );
      this.flow.tokenChecked(verification.ok ? 'ok' : verification.reason);
      return verdictOf(verification);
    });
  }

  verifySignature({ scope, token, request, at }: TokenCheck): TokenVerdict {
    try {
      return verdictOf(this.pricing.verifyQuoteSignature(scope, token, request, at));
    } catch (error: unknown) {
      throw translated(error);
    }
  }

  quote(
    ctx: OperationContext,
    scope: IntakeScope,
    request: QuoteRequestInput,
    mode: IntakePricingMode,
  ): Promise<Quote> {
    return translating(() =>
      this.pricing.quoteForScope(asOffersContext(ctx), scope, request, OPTIONS_OF_MODE[mode](request)),
    );
  }
}
