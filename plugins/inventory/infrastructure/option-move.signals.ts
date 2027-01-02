import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { INVENTORY_METRICS, INVENTORY_SPANS } from '../domain/constants';
import type { OptionMoveTelemetry } from '../domain/ports/option-move-telemetry.port';
import { OutcomeCounter } from './outcome-counter';
import { traced } from './traced';

const LOG_CONTEXT = 'Inventory';

@Injectable()
export class OptionMoveSignals implements OptionMoveTelemetry {
  private readonly moves = new OutcomeCounter(
    INVENTORY_METRICS.optionMoves,
    'Requests to move units to another option, by outcome',
  );

  async moved(...[asked, work]: Parameters<OptionMoveTelemetry['moved']>): Promise<void> {
    const done = await this.moves.around(() => traced(INVENTORY_SPANS.moveToOption, work));
    Logger.info(JSON.stringify({ event: 'inventory.moved_to_option', ...asked, ...done }), LOG_CONTEXT);
  }
}
