import type { OfferOptions, OrderEditPreview } from '@cod/shared';
import type { CartInput } from '../../domain/edit/cart';
import { cartEditOf } from '../../domain/edit/contact';
import { editReachOf } from '../../domain/edit/edit-rules';
import type { OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ORDER_OPS_SPANS, OUTCOME_OK } from '../../domain/signals/constants';
import { candidatesOf, NO_BREAKS, upsellLineOf } from '../../domain/upsell/candidates';
import { offerOptionsOf, type PricedCandidate, unavailableOptionsOf } from '../../domain/upsell/option-shape';
import type { EditPricingCaller } from '../edit/edit-request';
import type { OrderEditService, PreviewOf } from '../edit/order-edit.service';
import type { EditableOrder, LockedOrder } from '../edit/ports';
import { observeCall } from '../signals/observe';
import type { QuantityTierSource } from './ports';

/** What the upsell reads through: the order's tiers, and the edit's own read and preview for every price. */
export interface OfferOptionsPorts {
  readonly tiers: QuantityTierSource;
  readonly edits: Pick<OrderEditService, 'withPreviews'>;
  readonly signals: OrderFlowSignals;
}

/** The order as the edit read it once, and its previewer. */
interface HeldOrder {
  readonly order: EditableOrder;
  readonly locked: LockedOrder;
  readonly preview: PreviewOf;
}

/**
 * The agent's upsell (P4.S3, D4304). Every price is the order edit's own preview of the option's cart, so an option's
 * total is exactly what the Switch applies: the Switch is `POST /orders/:id/edit` with that cart, the order's own
 * buyer ({@link cartEditOf}) and the option's `total` as `expectedTotal` (no second write path). The order is read
 * once, then one engine call per candidate, at most `OFFER_OPTIONS_MAX`; nothing is written and no lock is taken.
 */
export class OfferOptionsService {
  constructor(private readonly ports: OfferOptionsPorts) {}

  /**
   * The order now and its priced options above it; `unavailable` says why there are none: several products, a gift
   * or an add-on (`multi-line`), or an order past editing (`not-editable`, not an error: the panel shows the reason).
   *
   * @throws {OrderNotFoundError} for an order outside the caller's reach.
   */
  optionsOf(caller: EditPricingCaller, id: string): Promise<OfferOptions> {
    let unavailable = false;
    return observeCall(
      () =>
        this.ports.signals.traced(ORDER_OPS_SPANS.offerOptions, async () => {
          const options = await this.optionsFor(caller, id);
          unavailable = options.unavailable !== undefined;
          return options;
        }),
      (ended) => {
        this.ports.signals.upsellOptionsEnded(ended);
      },
      () => (unavailable ? 'unavailable' : OUTCOME_OK),
    );
  }

  private optionsFor(caller: EditPricingCaller, id: string): Promise<OfferOptions> {
    return this.ports.edits.withPreviews(caller, id, (order, locked, preview) =>
      this.pricedOptions(caller, { order, locked, preview }),
    );
  }

  private async pricedOptions(caller: EditPricingCaller, { order, locked, preview }: HeldOrder): Promise<OfferOptions> {
    const units = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const stored = { quantity: units, total: order.total, shipping: locked.quotedShipping };
    // A settled payment refuses every priced edit, so no option could be switched to.
    if (editReachOf(order, locked.hasLiveFulfilment) !== 'all' || !locked.paymentEditable)
      return unavailableOptionsOf(stored, 'not-editable');
    const line = upsellLineOf(order.items);
    if (line === null) return unavailableOptionsOf(stored, 'multi-line');
    const breaks =
      line.productId === null
        ? NO_BREAKS
        : await this.ports.tiers.breaksOf(caller.scope, order.storeId, line.productId);
    const priced: PricedCandidate[] = [];
    // One at a time: the previews share the request's transaction and its connection.
    for (const candidate of candidatesOf(line.quantity, breaks)) {
      const cart = { lines: [{ variantId: line.variantId, quantity: candidate.quantity }] };
      const { after } = await preview(cartEditOf(order, cart));
      priced.push({ ...candidate, total: after.total, shipping: after.shipping });
    }
    return offerOptionsOf(stored, priced);
  }

  /**
   * The edit preview of the order at `cart`, with its own buyer and delivery; writes nothing.
   *
   * @throws {OrderEditRefusedError} the cart equals the order's, or the order is past editing.
   */
  repricePreview(caller: EditPricingCaller, id: string, cart: CartInput): Promise<OrderEditPreview> {
    return this.ports.edits.withPreviews(caller, id, (order, _locked, preview) => preview(cartEditOf(order, cart)));
  }
}
