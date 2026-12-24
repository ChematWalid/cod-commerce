import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { PACK_SAVES_METRIC, PLATFORM_METER_NAME } from '../domain/constants';
import { PACK_SAVE_OUTCOMES, type PackSaveOutcome, type PackSignalsPort } from '../domain/ports/pack-signals.port';

/** {@link PackSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelPackSignals implements PackSignalsPort, OnApplicationBootstrap {
  private cached: Counter | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      for (const outcome of PACK_SAVE_OUTCOMES) this.saves().add(0, { outcome });
    });
  }

  saved(outcome: PackSaveOutcome): void {
    quietly(() => {
      this.saves().add(1, { outcome });
    });
  }

  private saves(): Counter {
    this.cached ??= metrics
      .getMeter(PLATFORM_METER_NAME)
      .createCounter(PACK_SAVES_METRIC, { description: 'Pack saves by outcome' });
    return this.cached;
  }
}
