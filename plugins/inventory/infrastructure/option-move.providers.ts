import type { Provider } from '@nestjs/common';
import { MoveToOptionService } from '../application/move-to-option.service';
import { MovementRecorder } from '../application/movement-recorder.service';
import { StockItemWriter } from '../application/stock-item-writer';
import { OptionMoveTelemetry } from '../domain/ports/option-move-telemetry.port';
import type { StockDeskPorts } from '../domain/ports/stock-desk.port';
import { OptionMoveSignals } from './option-move.signals';
import { STOCK_DESK_PORTS } from './stock-desk.providers';

export const OPTION_MOVE_PROVIDERS: Provider[] = [
  { provide: OptionMoveTelemetry, useClass: OptionMoveSignals },
  {
    provide: MoveToOptionService,
    useFactory: (ports: StockDeskPorts, movements: MovementRecorder, writer: StockItemWriter) =>
      new MoveToOptionService({ ...ports, movements, writer, now: () => new Date() }),
    inject: [STOCK_DESK_PORTS, MovementRecorder, StockItemWriter],
  },
];
