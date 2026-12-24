import type { ReturnedGood, ReturnedGoods } from '../domain/ports/returned-goods.port';

/** How returns hands carriers its {@link ReturnedGoods}. */
export interface ReturnedGoodsRegistrar {
  register(goods: ReturnedGoods): void;
}

/** The injection token of the {@link ReturnedGoodsRegistrar}. */
export const RETURNED_GOODS_REGISTRAR = Symbol('RETURNED_GOODS_REGISTRAR');

/** The registered lookup, or no goods until one registers: an exchange then never leaves. */
export class RegisteredReturnedGoods implements ReturnedGoods, ReturnedGoodsRegistrar {
  private goods: ReturnedGoods | undefined;

  register(goods: ReturnedGoods): void {
    if (this.goods !== undefined) throw new Error('A returned goods lookup is already registered');
    this.goods = goods;
  }

  async of(...asked: Parameters<ReturnedGoods['of']>): Promise<readonly ReturnedGood[]> {
    return (await this.goods?.of(...asked)) ?? [];
  }
}
