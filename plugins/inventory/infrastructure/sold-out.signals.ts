import { quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { EventBus, type RequestContext, StockLevel, TransactionalConnection, VendureEvent } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../domain/constants';
import type { VariantStockChange } from '../domain/ports/movement-recorder.port';
import { type SaleState, type SellableChange, saleStateEntered } from '../domain/sellable';
import { contextOf } from './scope-context';

type NetChanges = Map<string, SellableChange>;

class SellableChangedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly netChanges: ReadonlyMap<string, SellableChange>,
  ) {
    super();
  }
}

const addTo = (net: NetChanges, changes: readonly VariantStockChange[]): void => {
  for (const { variantId, before, after } of changes) {
    net.set(variantId, { before: net.get(variantId)?.before ?? before, after });
  }
};

@Injectable()
export class SoldOutSignals implements OnApplicationBootstrap {
  private readonly byTransaction = new WeakMap<object, NetChanges>();
  private changed: Counter | undefined;

  constructor(
    private readonly events: EventBus,
    private readonly connection: TransactionalConnection,
  ) {}

  onApplicationBootstrap(): void {
    this.events.ofType(SellableChangedEvent).subscribe(({ netChanges }) => {
      for (const change of netChanges.values()) {
        const to = saleStateEntered(change);
        if (to !== null) this.count(to);
      }
    });
  }

  async stockChanged(scope: TenantScope, changes: readonly VariantStockChange[]): Promise<void> {
    const ctx = contextOf(scope);
    const transaction = this.transactionOf(ctx);
    const begun = transaction && this.byTransaction.get(transaction);
    const net: NetChanges = begun ?? new Map<string, SellableChange>();
    addTo(net, changes);
    if (begun !== undefined) return;
    if (transaction !== undefined) this.byTransaction.set(transaction, net);
    await this.events.publish(new SellableChangedEvent(ctx, net));
  }

  private transactionOf(ctx: RequestContext): object | undefined {
    const { queryRunner } = this.connection.getRepository(ctx, StockLevel);
    return queryRunner?.isTransactionActive === true ? queryRunner : undefined;
  }

  private count(to: SaleState): void {
    quietly(() => {
      this.changed ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(INVENTORY_METRICS.soldOutChanged, {
        description: 'Counted variants whose units for sale ran out or came back in a transaction, by what they became',
      });
      this.changed.add(1, { to });
    });
  }
}
