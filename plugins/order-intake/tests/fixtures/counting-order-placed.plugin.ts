import { OutboxConsumerRegistry, type OutboxDelivery, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RequestTenantScope, TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject } from '@nestjs/common';
import { PluginCommonModule, TransactionalConnection, VendurePlugin } from '@vendure/core';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** One row per committed run of the `order.placed` consumer (copy of the outbox's counting fixture, D3405). */
@Entity({ name: 'intake_order_placed_seen' })
export class OrderPlacedSeenEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 100 })
  idempotencyKey!: string;

  @Column({ type: 'varchar', length: 64 })
  quoteHash!: string;
}

/** A consumer of `order.placed` that records each run in the delivery's transaction. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformOutboxPlugin],
  entities: [OrderPlacedSeenEntity],
})
export class CountingOrderPlacedPlugin {
  constructor(
    @Inject(OutboxConsumerRegistry) private readonly registry: OutboxConsumerRegistry,
    @Inject(TransactionalConnection) private readonly connection: TransactionalConnection,
  ) {}

  onModuleInit(): void {
    this.registry.register({
      name: 'intake-order-placed-counter',
      topics: ['order.placed'],
      queue: 'order-effects',
      handle: async (delivery: OutboxDelivery, scope): Promise<void> => {
        const ctx = scope instanceof RequestTenantScope ? scope.ctx : undefined;
        await this.connection.getRepository(ctx, OrderPlacedSeenEntity).insert({
          idempotencyKey: delivery.idempotencyKey,
          quoteHash: String(delivery.payload['quoteHash']),
        });
      },
    });
  }
}
