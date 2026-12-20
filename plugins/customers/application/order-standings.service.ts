import type { SpamBlockReason } from '@cod/shared';
import {
  banAuthorityOf,
  type CustomerCaller,
  isWithin,
  mayBlockOf,
  reachStoresOf,
  seesStanding,
} from '../domain/customer-reach';
import type { BuyerStandings } from './buyer-standings.service';
import type { BuyerBanPort } from './ports/customer-projection.port';

/** A buyer's standing as an order list row or page shows it, decided for one caller (#525). */
export interface OrderStandingView {
  readonly isBanned: boolean;
  readonly banReason: SpamBlockReason | null;
  /** The customer the Ban button blocks; null unless the caller may block now. */
  readonly customerId: string | null;
  readonly canBlock: boolean;
}

/** The dialog reads the customer page (`GET /customers/:id`, `orders.customers.view`): without that reach the Ban button would be dead. */
const viewsWithin = (reach: CustomerCaller['reach'], storeIds: readonly string[]): boolean =>
  reach.view.length > 0 && isWithin(reachStoresOf(reach, reach.view), storeIds);

/**
 * The ban standing of the buyers on an order list or page, for the caller (#525): nothing for a caller spam keeps the
 * standing from (D4718), else each phone's standing, and the customer to block only for one who may block it as the
 * block endpoint rules (`orders.customers.manage` on a store the customer ordered in, plus spam's ban authority,
 * D4704) and view the customer (`orders.customers.view`, the dialog's own read), and who is not banned already. Read in the caller's own business only, through {@link BuyerStandings}.
 */
export class OrderStandings {
  constructor(
    private readonly standings: Pick<BuyerStandings, 'byPhones'>,
    private readonly bans: Pick<BuyerBanPort, 'mayBan'>,
  ) {}

  /** The standing of each of `phones` (E.164); empty when the caller may not learn standings. */
  async of(caller: CustomerCaller, phones: readonly string[]): Promise<ReadonlyMap<string, OrderStandingView>> {
    const { reach } = caller;
    const mayBan = this.bans.mayBan(banAuthorityOf(reach));
    if (!seesStanding(reach, mayBan)) return new Map();
    const found = await this.standings.byPhones(caller.scope, phones);
    return new Map(
      [...found].map(([phone, { isBanned, banReason, customerId, storeIds }]) => {
        const canBlock =
          customerId !== null && !isBanned && mayBlockOf(reach, mayBan, storeIds) && viewsWithin(reach, storeIds);
        return [phone, { isBanned, banReason, customerId: canBlock ? customerId : null, canBlock }];
      }),
    );
  }
}
