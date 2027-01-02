import type { MoveToOptionBody } from '@cod/shared';
import { MoveToOptionService } from '../../application/move-to-option.service';
import { CALLER, StockWorld } from './stock-world';

export class OptionWorld extends StockWorld {
  readonly withCarrier = new Map<string, number>();
  readonly missing = new Map<string, number>();
  private readonly options = new MoveToOptionService({
    ...{ ...this.ports, movements: this.movementRecorder, writer: this.writer },
    goods: { atCarrierOf: () => Promise.resolve(this.withCarrier) },
    missing: { openUnitsOf: (_store, variantId) => Promise.resolve(this.missing.get(variantId) ?? 0) },
    now: () => new Date(0),
  });

  moveToOption(
    itemId: string,
    units: Omit<MoveToOptionBody, 'damaged'> & Partial<Pick<MoveToOptionBody, 'damaged'>>,
    { seesPrices = true, request = this.requests.fresh() } = {},
  ): Promise<'moved' | 'repeated'> {
    return this.options.move(CALLER, { itemId, units: { damaged: 0, ...units }, seesPrices }, request);
  }
}
