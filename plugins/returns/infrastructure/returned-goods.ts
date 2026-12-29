import { RETURNED_GOODS_REGISTRAR, type ReturnedGoods, type ReturnedGoodsRegistrar } from '@cod/plugin-carriers';
import { returnedUnitIdOf } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { returnOfExchange } from '../domain/return-state';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';

/** Tells a dispatch which goods an exchange takes back: the units its return expects, never the whole order (R16). */
@Injectable()
export class ExchangeReturnedGoods implements ReturnedGoods, OnModuleInit {
  constructor(
    private readonly orders: ReturnedOrdersAdapter,
    private readonly returns: ReturnRepository,
    @Inject(RETURNED_GOODS_REGISTRAR) private readonly registrar: ReturnedGoodsRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register(this);
  }

  async of(...[scope, storeId, { originalId, exchangeId, asSent }]: Parameters<ReturnedGoods['of']>) {
    const record = returnOfExchange(await this.returns.ofOrder(scope, originalId), exchangeId);
    if (record === undefined || (record.state === 'void' && asSent !== true)) return [];
    const order = await this.orders.find(scope, [storeId], originalId, { names: true });
    if (order === null) return [];
    return record.items.map((unit) => ({
      productId: unit.productId,
      label: order.items.find(({ id }) => id === returnedUnitIdOf(unit))?.label ?? null,
      quantity: unit.quantity,
    }));
  }
}
