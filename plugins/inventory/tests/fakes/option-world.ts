import type { MoveToOptionBody } from '@cod/shared';
import { MoveToOptionService } from '../../application/move-to-option.service';
import { CALLER, StockWorld } from './stock-world';

export class OptionWorld extends StockWorld {
  private readonly options = new MoveToOptionService({
    ...{ ...this.ports, movements: this.movementRecorder, writer: this.writer },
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
