import { isLockConflict, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type {
  ArrivedGoods,
  AwaitedGoods,
  ReturnedStock,
  ReturnedStockRegistrar,
  ReturnedStockSignals,
  ReturnPlaceRefusal,
  StockedReturn,
  StockMove,
  UndoneGoods,
} from '../domain/ports/returned-stock.port';
import { ReturnsSignals } from './returns.signals';

@Injectable()
export class RegisteredReturnedStock implements ReturnedStock, ReturnedStockRegistrar {
  private stock: ReturnedStock | undefined;

  constructor(@Inject(ReturnsSignals) private readonly signals: ReturnedStockSignals) {}

  register(stock: ReturnedStock): void {
    if (this.stock !== undefined) throw new Error('What moves the stock of returns is already registered');
    this.stock = stock;
  }

  async processed(tx: TenantScope, goods: ArrivedGoods): Promise<void> {
    await this.told(tx, 'processed', [goods], () => this.registered().processed(tx, goods));
  }

  async reversed(tx: TenantScope, goods: readonly UndoneGoods[]): Promise<void> {
    await this.told(tx, 'reversed', goods, () => this.registered().reversed(tx, goods));
  }

  refusalOf(...asked: Parameters<ReturnedStock['refusalOf']>): Promise<ReturnPlaceRefusal | null> {
    return this.registered().refusalOf(...asked);
  }

  foundOf(scope: TenantScope, goods: AwaitedGoods): Promise<ReadonlyMap<string, number>> {
    return this.registered().foundOf(scope, goods);
  }

  private async told(
    tx: TenantScope,
    move: StockMove,
    goods: readonly StockedReturn[],
    work: () => Promise<void>,
  ): Promise<void> {
    try {
      await work();
    } catch (error: unknown) {
      if (!isLockConflict(error)) this.signals.stockFailed(tx, move, goods, error);
      throw error;
    }
  }

  private registered(): ReturnedStock {
    if (this.stock === undefined) throw new Error('Nothing is registered to move the stock of returns');
    return this.stock;
  }
}
