import type { InjectionToken, Provider } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { IntakeService } from '../application/intake.service';
import { IntakeSignalsService } from '../application/intake-signals.service';
import { IntakeSpoolReplayService, type IntakeSpoolReplayPorts } from '../application/intake-spool-replay.service';
import { IntakeSpoolService, type IntakeSpoolServicePorts } from '../application/intake-spool.service';
import { IntakeTransaction } from '../application/intake-transaction';
import type { SpoolReplayLogger } from '../domain/ports/intake-spool.port';
import { fromPorts } from './from-ports';
import { OtelIntakeFlowMeter } from './intake-flow.signals';
import { FlagIntakeSpoolSwitch } from './intake-spool-flag';
import { OffersIntakePricing } from './offers-pricing.adapter';
import { SPOOL_LENGTH_PROVIDERS } from './spool-length.source';
import { TenancySpoolStoreContexts } from './spool-store-contexts';
import { IoredisSpoolValkey, SPOOL_VALKEY } from './spool-valkey';
import { ValkeyIntakeSpool } from './valkey-intake-spool';
import { ValkeyReplayGuard } from './valkey-replay-guard';

/** Injection token of the replay's {@link SpoolReplayLogger}. */
const SPOOL_REPLAY_LOGGER: unique symbol = Symbol('SpoolReplayLogger');

const LOG_CONTEXT = 'OrderIntakeSpool';
const replayLine = (message: string): string => JSON.stringify({ event: 'order_intake.spool.replay', message });

const replayLogger = (): SpoolReplayLogger => ({
  warn: (message) => {
    Logger.warn(replayLine(message), LOG_CONTEXT);
  },
  error: (message) => {
    Logger.error(replayLine(message), LOG_CONTEXT);
  },
});

const SPOOL_SERVICE_PORTS = {
  intake: IntakeService,
  pricing: OffersIntakePricing,
  guards: IntakeSignalsService,
  spool: ValkeyIntakeSpool,
  flag: FlagIntakeSpoolSwitch,
} as const satisfies Record<keyof IntakeSpoolServicePorts, InjectionToken>;

const SPOOL_REPLAY_PORTS = {
  intake: IntakeService,
  pricing: OffersIntakePricing,
  placement: IntakeTransaction,
  replay: ValkeyReplayGuard,
  spool: ValkeyIntakeSpool,
  stores: TenancySpoolStoreContexts,
  logger: SPOOL_REPLAY_LOGGER,
  flow: OtelIntakeFlowMeter,
} as const satisfies Record<keyof IntakeSpoolReplayPorts, InjectionToken>;

/**
 * The degraded-mode spool (D3417, D3424): its Valkey client and stream, the flag and store-context adapters, the
 * length source platform-metrics reads (D3418), and the two use cases. The intake's own providers come from
 * `ORDER_INTAKE_PROVIDERS`.
 */
export const INTAKE_SPOOL_PROVIDERS: Provider[] = [
  IoredisSpoolValkey,
  { provide: SPOOL_VALKEY, useExisting: IoredisSpoolValkey },
  ValkeyIntakeSpool,
  ...SPOOL_LENGTH_PROVIDERS,
  FlagIntakeSpoolSwitch,
  TenancySpoolStoreContexts,
  { provide: SPOOL_REPLAY_LOGGER, useFactory: replayLogger },
  fromPorts(IntakeSpoolService, SPOOL_SERVICE_PORTS),
  fromPorts(IntakeSpoolReplayService, SPOOL_REPLAY_PORTS),
];
