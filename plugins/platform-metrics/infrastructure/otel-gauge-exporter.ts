import {
  type BatchObservableCallback,
  type BatchObservableResult,
  type Meter,
  metrics,
  type ObservableGauge,
} from '@opentelemetry/api';
import type { GaugeReading, PlatformGaugesService } from '../application/platform-gauges.service';
import { METER_NAME, METRIC_NAMES, type MetricName } from '../domain/constants';

/** The description and unit of each gauge; `s` for ages, a curly-brace annotation for counts. */
const GAUGE_SPECS: Readonly<Record<MetricName, { readonly description: string; readonly unit: string }>> = {
  [METRIC_NAMES.outboxPending]: { description: 'Outbox events not yet relayed', unit: '{event}' },
  [METRIC_NAMES.outboxOldestAge]: { description: 'Age of the oldest pending outbox event', unit: 's' },
  [METRIC_NAMES.outboxParked]: { description: 'Retained outbox deliveries that were parked', unit: '{delivery}' },
  [METRIC_NAMES.outboxFailed]: { description: 'Retained outbox deliveries that failed', unit: '{delivery}' },
  [METRIC_NAMES.schedulerLastSuccessAge]: { description: 'Time since a scheduled task last succeeded', unit: 's' },
  [METRIC_NAMES.queuePoolJobs]: { description: 'Jobs of a worker pool by state', unit: '{job}' },
  [METRIC_NAMES.queueJobs]: { description: 'Jobs of a queue by state (sampled, oldest first)', unit: '{job}' },
  [METRIC_NAMES.queueOldestWaitingAge]: { description: 'Age of the oldest waiting job of a queue', unit: 's' },
  [METRIC_NAMES.intakeSpoolLength]: { description: 'Orders waiting in the intake spool', unit: '{order}' },
  [METRIC_NAMES.intakeSpoolDeadLetterLength]: { description: 'Orders the spool replay gave up on', unit: '{order}' },
  [METRIC_NAMES.dispatchOldestAge]: { description: 'Age of the oldest parcel still dispatching', unit: 's' },
  [METRIC_NAMES.parcelActionOldestAge]: { description: 'Age of the oldest open parcel request', unit: 's' },
  [METRIC_NAMES.parcelsInDoubt]: { description: 'Parcels a carrier neither confirmed nor denied', unit: '{parcel}' },
  [METRIC_NAMES.parcelInDoubtOldestAge]: { description: 'Age of the oldest parcel in doubt', unit: 's' },
  [METRIC_NAMES.parcelsNotAdopted]: { description: 'Parcels at a carrier that no order follows', unit: '{parcel}' },
  [METRIC_NAMES.parcelsOverdue]: { description: 'Parcels dispatching for longer than they may', unit: '{parcel}' },
  [METRIC_NAMES.inboundWebhookBacklog]: { description: 'Stored webhooks not yet processed', unit: '{webhook}' },
  [METRIC_NAMES.inventoryLocationsShort]: { description: 'Variants short at rest', unit: '{variant}' },
  [METRIC_NAMES.webhooksKillSwitch]: { description: '1 while the webhook gateway is off', unit: '{switch}' },
};

/**
 * Publishes the platform gauges on the OpenTelemetry meter. The values are read once per export of the SDK's
 * metric reader (60 s by default); without the SDK preload (`OTEL_EXPORTER_OTLP_ENDPOINT` unset) the global meter
 * is a no-op and nothing is ever read.
 */
export class OtelGaugeExporter {
  private registration: { readonly callback: BatchObservableCallback; readonly gauges: ObservableGauge[] } | null =
    null;

  constructor(
    private readonly gauges: Pick<PlatformGaugesService, 'read'>,
    private readonly meter: Meter = metrics.getMeter(METER_NAME),
  ) {}

  /** Creates the gauges and their batch callback; a second call does nothing. */
  start(): void {
    if (this.registration !== null) return;
    const instruments = new Map<MetricName, ObservableGauge>(
      Object.entries(GAUGE_SPECS).map(([name, spec]) => [
        name as MetricName,
        this.meter.createObservableGauge(name, spec),
      ]),
    );
    const callback: BatchObservableCallback = async (result: BatchObservableResult) => {
      for (const value of await this.gauges.read()) observe(result, instruments, value);
    };
    const gauges = [...instruments.values()];
    this.meter.addBatchObservableCallback(callback, gauges);
    this.registration = { callback, gauges };
  }

  /** Stops reading the gauges. */
  stop(): void {
    if (this.registration === null) return;
    this.meter.removeBatchObservableCallback(this.registration.callback, this.registration.gauges);
    this.registration = null;
  }
}

function observe(
  result: BatchObservableResult,
  instruments: Map<MetricName, ObservableGauge>,
  value: GaugeReading,
): void {
  const gauge = instruments.get(value.metric);
  if (gauge !== undefined) result.observe(gauge, value.value, value.attributes);
}
