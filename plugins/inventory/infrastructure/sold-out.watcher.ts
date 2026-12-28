import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  Allocation,
  EventBus,
  type RequestContext,
  Sale,
  type StockMovement,
  StockMovementEvent,
  TransactionalConnection,
} from '@vendure/core';
import type { StorefrontNews } from '../domain/ports/movement-recorder.port';
import { flipsSoldOut } from '../domain/sellable';
import { CatalogStorefrontNews } from './catalog-storefront-news';
import { InventoryItemEntity } from './inventory-item.entity';

interface SellableRow {
  readonly businessId: string;
  readonly storeId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly sellable: number;
}

const SELLABLE_SQL = `
  SELECT item."businessId"::text AS "businessId", item."storeId"::text AS "storeId",
    variant."productId"::text AS "productId", variant.id::text AS "variantId",
    sum(level."stockOnHand" - level."stockAllocated")::int AS sellable
  FROM inventory_item item
  JOIN product_variant variant ON variant.id = item."variantId" AND variant."trackInventory" = 'TRUE'
  JOIN stock_level level ON level."productVariantId" = variant.id
  WHERE item."variantId" = ANY($1::bigint[])
  GROUP BY item."businessId", item."storeId", variant.id
  ORDER BY variant.id`;

function sellableChangeOf(movement: StockMovement): number {
  if (movement instanceof Sale) return 0;
  return movement instanceof Allocation ? -movement.quantity : movement.quantity;
}

function changesByVariant(movements: readonly StockMovement[]): ReadonlyMap<string, number> {
  const changes = new Map<string, number>();
  for (const movement of movements) {
    const variantId = String(movement.productVariant.id);
    changes.set(variantId, (changes.get(variantId) ?? 0) + sellableChangeOf(movement));
  }
  return new Map([...changes].filter(([, change]) => change !== 0));
}

@Injectable()
export class SoldOutWatcher implements OnModuleInit {
  constructor(
    private readonly events: EventBus,
    private readonly connection: TransactionalConnection,
    @Inject(CatalogStorefrontNews) private readonly storefront: StorefrontNews,
  ) {}

  onModuleInit(): void {
    this.events.registerBlockingEventHandler({
      event: StockMovementEvent,
      id: 'inventory-sold-out',
      handler: ({ ctx, stockMovements }) => this.tellFlips(ctx, changesByVariant(stockMovements)),
    });
  }

  private async tellFlips(ctx: RequestContext, changes: ReadonlyMap<string, number>): Promise<void> {
    if (changes.size === 0) return;
    const rows = await this.connection
      .getRepository(ctx, InventoryItemEntity)
      .query<SellableRow[]>(SELLABLE_SQL, [[...changes.keys()]]);
    const flipped = rows.filter(({ variantId, sellable }) =>
      flipsSoldOut({ before: sellable - (changes.get(variantId) ?? 0), after: sellable }),
    );
    for (const { businessId, storeId, productId } of new Map(flipped.map((row) => [row.productId, row])).values()) {
      await this.storefront.changed(new RequestTenantScope(ctx, toBusinessId(businessId)), storeId, productId);
    }
  }
}
