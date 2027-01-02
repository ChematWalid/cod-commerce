import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import { CodOrderItemComponentEntity } from './cod-order-item-component.entity';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';
import { requireTransaction } from './cod-order-locks';

/** What the buyer kept of one unit of `orderUnitsOf`; null for all of it. */
export interface AcceptedUnits {
  readonly itemId: string;
  readonly componentId: string | null;
  readonly acceptedQuantity: number | null;
}

/** What stands on an order: the worth of what was kept, that all of it was, or the cash of a parcel that came back. */
export interface StandingAcceptance {
  readonly acceptanceId: string | null;
  readonly acceptanceVersion: string;
  readonly acceptedTotal: number | null;
  readonly returnedCash: number | null;
  readonly keptEverything: boolean;
}

const NOTHING_STANDS = { acceptanceId: null, acceptedTotal: null, returnedCash: null, keptEverything: false } as const;

/** The one writer of what a buyer kept of an order, in the caller's transaction, under the lock of the order (D6600). */
@Injectable()
export class CodOrderAcceptanceWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;
  private readonly components: TenantRepository<CodOrderItemComponentEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
    this.components = repositories.for(CodOrderItemComponentEntity);
  }

  async record(
    tx: TenantScope,
    codOrderId: string,
    standing: StandingAcceptance,
    units: readonly AcceptedUnits[],
  ): Promise<void> {
    requireTransaction(this.orders, tx);
    if ((await this.orders.update(tx, { id: codOrderId }, { ...standing })) === 0) {
      throw new Error(`No order ${codOrderId} to record an acceptance on`);
    }
    await this.clearUnits(tx, codOrderId);
    for (const unit of units) await this.accept(tx, codOrderId, unit);
  }

  async takeBack(tx: TenantScope, codOrderId: string): Promise<void> {
    requireTransaction(this.orders, tx);
    const standing = { id: codOrderId, acceptanceId: Not(IsNull()) };
    const cleared = await this.orders.update(tx, standing, { ...NOTHING_STANDS, acceptanceVersion: this.ids.next() });
    if (cleared > 0) await this.clearUnits(tx, codOrderId);
  }

  private async accept(tx: TenantScope, codOrderId: string, unit: AcceptedUnits): Promise<void> {
    const { itemId, componentId, acceptedQuantity } = unit;
    if (acceptedQuantity === null) return;
    const accepted = { acceptedQuantity };
    const written =
      componentId === null
        ? await this.items.update(tx, { id: itemId, codOrderId }, accepted)
        : await this.components.update(tx, { id: componentId, itemId }, accepted);
    if (written === 0) throw new Error(`Order ${codOrderId} has no units ${componentId ?? itemId}`);
  }

  private async clearUnits(tx: TenantScope, codOrderId: string): Promise<void> {
    const acceptedQuantity = Not(IsNull());
    await this.items.update(tx, { codOrderId, acceptedQuantity }, { acceptedQuantity: null });
    const items = await this.items.find(tx, { where: { codOrderId } });
    const itemId = In(items.map(({ id }) => id));
    await this.components.update(tx, { itemId, acceptedQuantity }, { acceptedQuantity: null });
  }
}
