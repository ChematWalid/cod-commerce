import {
  type AcceptanceForm,
  type AcceptanceQuote,
  type AcceptanceQuoteBody,
  acceptedTotalOf,
  collectedCashOf,
  exchangeSettlementOf,
} from '@cod/shared';
import { asksOf, isExchange, itemsKept, keptOf, partlyKeptOf } from '../domain/acceptance-rules';
import type { AcceptanceMembers } from '../domain/ports/acceptance.port';
import type { AcceptanceStandingReader } from './acceptance-standing';

/** What the member sees before they say what the buyer kept; writes nothing. */
export class AcceptanceFormService<Ctx> {
  constructor(
    private readonly members: AcceptanceMembers<Ctx>,
    private readonly standing: Pick<AcceptanceStandingReader, 'shown' | 'blockOf'>,
  ) {}

  form(ctx: Ctx, orderId: string): Promise<AcceptanceForm> {
    return this.members.run(ctx, async (member) => {
      const found = await this.standing.shown(member, orderId);
      const { order } = found;
      const { acceptanceId, acceptanceVersion: version, total, shippingPrice: shipping } = order;
      const asks = asksOf(order);
      const kept = keptOf(order);
      return {
        blocked: await this.standing.blockOf(member, found),
        ...{ asks, acceptanceId, version, total, shipping, isExchange: isExchange(order) },
        cash: acceptanceId === null ? null : collectedCashOf(order),
        units: order.items.map(({ id, itemId, componentId, label, pack, quantity: ordered }) => ({
          ...{ itemId, componentId, label, packLabel: pack?.label ?? null, ordered },
          kept: asks === 'cash-only' ? 0 : (kept.get(id) ?? ordered),
        })),
      };
    });
  }

  quote(ctx: Ctx, orderId: string, { kept }: AcceptanceQuoteBody): Promise<AcceptanceQuote> {
    return this.members.run(ctx, async (member) => {
      const { order } = await this.standing.shown(member, orderId);
      const expected = acceptedTotalOf(order, itemsKept(order, partlyKeptOf(order, kept)));
      if (order.exchangeCredit === null) return { expected, collect: expected, owed: 0 };
      const { collect, owed } = exchangeSettlementOf({
        ...{ total: expected, credit: order.exchangeCredit, outcome: 'delivered' },
      });
      return { expected, collect, owed };
    });
  }
}
