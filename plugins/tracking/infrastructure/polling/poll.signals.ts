import { quietly } from '@cod/plugin-platform-jobs';
import { type Meter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { TRACKING_METER_NAME, TRACKING_METRICS as M, TRACKING_SPANS } from '../../domain/constants';
import type { PolledAccount, PollSignals } from '../../domain/ports/poll.port';

const LOG_CONTEXT = 'Tracking';
const refOf = ({ accountId, businessId, system }: PolledAccount) => ({ businessId, accountId, system });

/** Polling as JSON log lines (ids and codes only), two counters and a span; a failing meter never reaches the poll. */
export const pollSignalsOn = (meterOf: () => Meter = () => metrics.getMeter(TRACKING_METER_NAME)): PollSignals => ({
  polling: (work) =>
    trace.getTracer(TRACKING_METER_NAME).startActiveSpan(TRACKING_SPANS.poll, async (span) => {
      try {
        return await work();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    }),
  asked: ({ account, result, why }) => {
    quietly(() => {
      meterOf()
        .createCounter(M.polls, { description: 'Questions to carriers about parcels, by carrier system and result' })
        .add(1, { carrier_system: account.system, result });
    });
    if (result === 'answered') return;
    Logger.warn(JSON.stringify({ event: 'tracking.poll.unanswered', ...refOf(account), result, why }), LOG_CONTEXT);
  },
  checked: (system, result) => {
    quietly(() => {
      meterOf()
        .createCounter(M.polledParcels, {
          description: 'Parcels checked at their carrier, by carrier system and result',
        })
        .add(1, { carrier_system: system, result });
    });
  },
  faulted: ({ account, parcelId, error }) => {
    const line = { event: 'tracking.poll.faulted', ...refOf(account), parcelId, error };
    Logger.error(JSON.stringify(line), LOG_CONTEXT);
  },
});

/** The one instance the plugin reports to. */
export const pollSignals = pollSignalsOn();
