import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { BuyerBanService } from '../application/buyer-ban.service';
import { BuyerBans } from '../application/buyer-bans.service';
import { HeldOrdersService } from '../application/held-orders.service';
import { GOODS_NAMES, type GoodsNamesPort } from '../application/ports/goods-names.port';
import { HELD_ORDERS, type HeldOrdersPort } from '../application/ports/held-orders.port';
import {
  SPAM_BAN_EVENTS,
  SPAM_BLOCKS,
  SPAM_TRANSACTIONS,
  type SpamBanEventsPort,
  type SpamBlockStore,
  type SpamTransactionPort,
} from '../application/ports/spam-blocks.port';
import { SPAM_RULES, type SpamRuleStore } from '../application/ports/spam-rules.port';
import {
  ALLOWED_PHONES,
  SPAM_SETTINGS,
  type SpamListStore,
  type SpamSettingsStore,
  TRUSTED_DEVICES,
} from '../application/ports/spam-lists.port';
import { SpamListsService } from '../application/spam-lists.service';
import { SpamSettingsService } from '../application/spam-settings.service';
import { AllowedPhoneEntity } from './allowed-phone.entity';
import { DeviceTrustedConsumer } from './device-trusted.consumer';
import { OrderIntakeGoodsNames } from './order-intake-goods-names.adapter';
import { OrderIntakeHeldOrders } from './order-intake-held-orders.adapter';
import { OutboxSpamBanEvents } from './spam-ban.outbox';
import { TypeOrmSpamBlocks } from './spam-block.repository';
import { TypeOrmSpamList } from './spam-list.repository';
import { TypeOrmSpamSettings } from './spam-settings.repository';
import { TenantSpamTransactions } from './spam-transactions';
import { TrustedDeviceEntity } from './trusted-device.entity';

const LIST_DEPS = [TenantRepositoryFactory, SNOWFLAKE_ID_GENERATOR, TransactionalConnection];

/**
 * The held review, the bans, the business-wide lists and the store settings (P4.S5 Tasks 9-11): the adapters behind
 * their ports, and the Nest-free use cases built from them, as `application/` stays framework-free.
 */
export const SPAM_REVIEW_PROVIDERS: Provider[] = [
  { provide: HELD_ORDERS, useClass: OrderIntakeHeldOrders },
  { provide: GOODS_NAMES, useClass: OrderIntakeGoodsNames },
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
    provide: BuyerBanService,
    useFactory: (blocks: SpamBlockStore, bans: BuyerBans) => new BuyerBanService(blocks, bans),
    inject: [SPAM_BLOCKS, BuyerBans],
  },
  {
    provide: HeldOrdersService,
    useFactory: (held: HeldOrdersPort, bans: BuyerBans, rules: SpamRuleStore, goods: GoodsNamesPort) =>
      new HeldOrdersService({ held, bans, rules, goods }),
    inject: [HELD_ORDERS, BuyerBans, SPAM_RULES, GOODS_NAMES],
  },
  {
    provide: ALLOWED_PHONES,
    useFactory: (
      repositories: TenantRepositoryFactory,
      ids: SnowflakeIdGeneratorPort,
      connection: TransactionalConnection,
    ) =>
      new TypeOrmSpamList(repositories.for(AllowedPhoneEntity), 'phoneE164', ids, {
        connection,
        entity: AllowedPhoneEntity,
      }),
    inject: LIST_DEPS,
  },
  {
    provide: TRUSTED_DEVICES,
    useFactory: (
      repositories: TenantRepositoryFactory,
      ids: SnowflakeIdGeneratorPort,
      connection: TransactionalConnection,
    ) =>
      new TypeOrmSpamList(repositories.for(TrustedDeviceEntity), 'deviceKey', ids, {
        connection,
        entity: TrustedDeviceEntity,
      }),
    inject: LIST_DEPS,
  },
  {
    provide: SpamListsService,
    useFactory: (allowed: SpamListStore, trusted: SpamListStore, blocks: SpamBlockStore, bans: BuyerBans) =>
      new SpamListsService({ allowed, trusted, blocks, bans }),
    inject: [ALLOWED_PHONES, TRUSTED_DEVICES, SPAM_BLOCKS, BuyerBans],
  },
  { provide: SPAM_SETTINGS, useClass: TypeOrmSpamSettings },
  {
    provide: SpamSettingsService,
    useFactory: (settings: SpamSettingsStore) => new SpamSettingsService(settings),
    inject: [SPAM_SETTINGS],
  },
  DeviceTrustedConsumer,
];
