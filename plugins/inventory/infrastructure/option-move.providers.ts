import type { Provider } from '@nestjs/common';
import { MoveToOptionService } from '../application/move-to-option.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { StockItemWriter } from '../application/stock-item-writer';
import { OptionMoveTelemetry } from '../domain/ports/option-move-telemetry.port';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { InventoryTotalsReader } from './inventory-totals.reader';
import { MissingGoodsRepository } from './missing-goods.repository';
import { OptionMoveSignals } from './option-move.signals';
import { STOCK_DESK_PORTS } from './stock-desk.providers';

type MoveDependencies = [
  StockDeskPorts,
  MovementRecorder,
  StockItemWriter,
  InventoryTotalsReader,
  MissingGoodsRepository,
];

export const OPTION_MOVE_PROVIDERS: Provider[] = [
  { provide: OptionMoveTelemetry, useClass: OptionMoveSignals },
  {
    provide: MoveToOptionService,
    useFactory: (...[ports, movements, writer, goods, missing]: MoveDependencies) =>
      new MoveToOptionService({ ...ports, movements, writer, goods, missing, now: () => new Date() }),
    inject: [STOCK_DESK_PORTS, MovementRecorder, StockItemWriter, InventoryTotalsReader, MissingGoodsRepository],
  },
];
