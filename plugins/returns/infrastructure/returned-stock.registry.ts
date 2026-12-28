import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  ArrivedGoods,
  ReturnedStock,
  ReturnedStockRegistrar,
  UndoneGoods,
} from '../domain/ports/returned-stock.port';

@Injectable()
export class RegisteredReturnedStock implements ReturnedStock, ReturnedStockRegistrar {
  private stock: ReturnedStock | undefined;

  register(stock: ReturnedStock): void {
    if (this.stock !== undefined) throw new Error('What moves the stock of returns is already registered');
    this.stock = stock;
  }

  async processed(tx: TenantScope, goods: ArrivedGoods): Promise<void> {
    await this.registered().processed(tx, goods);
  }

  async reversed(tx: TenantScope, goods: readonly UndoneGoods[]): Promise<void> {
    await this.registered().reversed(tx, goods);
  }

  private registered(): ReturnedStock {
    if (this.stock === undefined) throw new Error('Nothing is registered to move the stock of returns');
    return this.stock;
  }
}
