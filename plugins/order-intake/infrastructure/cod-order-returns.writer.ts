import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type FindOptionsWhere, IsNull } from 'typeorm';
import { CodOrderEntity } from './cod-order.entity';

/** An exchange just placed, by public order ids; `credit` is what the returned goods are worth, whole DZD. */
export interface ExchangeLink {
  readonly originalId: string;
  readonly exchangeId: string;
  readonly credit: number;
  readonly isCurrent: boolean;
}

export type CurrentExchange = Pick<ExchangeLink, 'originalId' | 'exchangeId'>;

type ExchangeColumns = Pick<CodOrderEntity, 'exchangeSiblingOrderId' | 'exchangeOfOrderId' | 'exchangeCredit'>;

/** The one writer of `cod_order`'s exchange columns (P5.S3), in the caller's transaction. */
@Injectable()
export class CodOrderReturnsWriter {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  /**
   * Makes `exchangeId` an exchange of the original, once, with its credit frozen (D5315). A replaced exchange keeps its
   * own link to the original.
   * @throws Error when the business misses either order, when `exchangeId` already is an exchange, or when both are one
   * order, so the caller's transaction rolls back.
   */
  async link(scope: TenantScope, { originalId, exchangeId, credit, isCurrent }: ExchangeLink): Promise<void> {
    if (originalId === exchangeId) throw new Error(`Order ${exchangeId} cannot be its own exchange`);
    if (isCurrent) await this.makeCurrent(scope, { originalId, exchangeId });
    await this.set(
      scope,
      { id: exchangeId, exchangeOfOrderId: IsNull() },
      { exchangeOfOrderId: originalId, exchangeCredit: credit },
    );
  }

  /** Makes `exchangeId` the exchange the original names. */
  makeCurrent(scope: TenantScope, { originalId, exchangeId }: CurrentExchange): Promise<void> {
    return this.set(scope, { id: originalId }, { exchangeSiblingOrderId: exchangeId });
  }

  private async set(
    scope: TenantScope,
    where: FindOptionsWhere<CodOrderEntity> & { id: string },
    columns: Partial<ExchangeColumns>,
  ): Promise<void> {
    if ((await this.orders.update(scope, where, columns)) === 0) {
      throw new Error(`No order ${where.id} to link an exchange to`);
    }
  }
}
