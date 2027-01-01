import type { Quote } from '@cod/shared';
import { IntakeService } from '../../application/intake.service';
import { IntakeTransaction } from '../../application/intake-transaction';
import type { TokenVerdict } from '../../domain/intake';
import type { CodOrderStore } from '../../domain/ports/cod-order-store.port';
import type { InFlightMarkerPort } from '../../domain/ports/intake-effects.port';
import type { IntakeHoldStore } from '../../domain/ports/intake-hold-store.port';
import type { OrderWriterPort } from '../../domain/ports/order-writer.port';
import { DefaultSpamGate, type SpamGate } from '../../domain/spam-gate';
import {
  type GuardFindings,
  NO_TWIN,
  recordingGuards,
  recordingOrders,
  recordingPricing,
  recordingTransactionPorts,
  type StepLog,
} from './recording-ports';

/** What a test changes in the service's fakes: the order writer, what the screening finds and the gate. */
interface ServiceFakes extends GuardFindings {
  readonly writer?: OrderWriterPort;
  readonly gate?: SpamGate;
  readonly holds?: IntakeHoldStore;
  readonly orders?: CodOrderStore;
  readonly inflight?: InFlightMarkerPort;
  /** What the replay cache holds for the token at each look; nothing by default. */
  readonly peek?: () => Promise<string | null>;
  readonly quoteNow?: () => Quote;
}

/** The service over recording fakes; the transaction's steps and the replay cache writes land in `steps` too. */
export function serviceWith(steps: StepLog, verdict: TokenVerdict, fakes: ServiceFakes = {}): IntakeService {
  const transactionPorts = recordingTransactionPorts(steps);
  return new IntakeService({
    pricing: recordingPricing(steps, verdict, fakes.quoteNow),
    orders: fakes.orders ?? recordingOrders(steps),
    guards: recordingGuards(steps, fakes),
    gate: fakes.gate ?? new DefaultSpamGate(),
    replay: {
      peek: fakes.peek ?? (() => Promise.resolve(null)),
      remember: (_hash, ref) => {
        steps.push(`remember:${ref}`);
        return Promise.resolve();
      },
    },
    meter: { increment: () => undefined },
    placement: new IntakeTransaction({
      ...transactionPorts,
      writer: fakes.writer ?? transactionPorts.writer,
      holds: fakes.holds ?? transactionPorts.holds,
    }),
    inflight: fakes.inflight ?? NO_TWIN,
  });
}
