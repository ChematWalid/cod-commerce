import type { Provider } from '@nestjs/common';
import { BuyerBans } from '../application/buyer-bans.service';
import { HeldOrdersService } from '../application/held-orders.service';
import { HELD_ORDERS, type HeldOrdersPort } from '../application/ports/held-orders.port';
import {
  SPAM_BAN_EVENTS,
  SPAM_BLOCKS,
  SPAM_TRANSACTIONS,
  type SpamBanEventsPort,
  type SpamBlockStore,
  type SpamTransactionPort,
} from '../application/ports/spam-blocks.port';
import { OrderIntakeHeldOrders } from './order-intake-held-orders.adapter';
import { OutboxSpamBanEvents } from './spam-ban.outbox';
import { TypeOrmSpamBlocks } from './spam-block.repository';
import { TenantSpamTransactions } from './spam-transactions';

/**
 * The held review and the bans (P4.S5 Tasks 9-11): the adapters behind their ports, and the Nest-free use cases built
 * from them, as `application/` stays framework-free.
 */
export const SPAM_REVIEW_PROVIDERS: Provider[] = [
  { provide: HELD_ORDERS, useClass: OrderIntakeHeldOrders },
  { provide: SPAM_BLOCKS, useClass: TypeOrmSpamBlocks },
  { provide: SPAM_TRANSACTIONS, useClass: TenantSpamTransactions },
  { provide: SPAM_BAN_EVENTS, useClass: OutboxSpamBanEvents },
  {
    provide: BuyerBans,
    useFactory: (blocks: SpamBlockStore, transactions: SpamTransactionPort, events: SpamBanEventsPort) =>
      new BuyerBans({ blocks, transactions, events }),
    inject: [SPAM_BLOCKS, SPAM_TRANSACTIONS, SPAM_BAN_EVENTS],
  },
  {
    provide: HeldOrdersService,
    useFactory: (held: HeldOrdersPort, bans: BuyerBans) => new HeldOrdersService({ held, bans }),
    inject: [HELD_ORDERS, BuyerBans],
  },
];
