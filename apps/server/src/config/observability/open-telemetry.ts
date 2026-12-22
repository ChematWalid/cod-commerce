import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK, type NodeSDKConfiguration } from '@opentelemetry/sdk-node';
import { getSdkConfiguration } from '@vendure/telemetry-plugin/preload';
import type { TelemetrySettings } from '../telemetry-env';
import { METRIC_VIEWS } from './metric-views';
import { RedactingSpanProcessor } from './redacting-span-processor';

/** How often the metric reader collects the gauges and exports them (ADR 0015 dashboards read 1 min points). */
export const METRIC_EXPORT_INTERVAL_MS = 60_000;

/** The `service.namespace` of every role; `service.name` is `cod-<role>`. */
export const SERVICE_NAMESPACE = 'cod';

/** One of the instrumentations the SDK configuration lists. */
type SdkInstrumentation = Extract<
  NonNullable<NodeSDKConfiguration['instrumentations']>[number],
  { instrumentationName: string }
>;

/** The ioredis instrumentation among Vendure's defaults, told apart by its package name. */
export const IOREDIS_INSTRUMENTATION_NAME = '@opentelemetry/instrumentation-ioredis';

/** A Redis `db.statement` holding only the command: never a key or an argument. */
const commandNameOnly = (commandName: string): string => commandName;

/**
 * Makes the ioredis spans record the command name alone. Its default serializer records the arguments of EVALSHA and
 * friends: the rate limiter's key holds the client address and a BullMQ job's arguments its data (ADR 0015 "PII
 * scrubbing"). The collector strips them too; this keeps them out of the process's exports in the first place.
 * The instances are configured in place: building new ones would patch ioredis twice.
 */
export function withRedisCommandNamesOnly(instrumentations: readonly SdkInstrumentation[]): void {
  for (const instrumentation of instrumentations) {
    if (instrumentation.instrumentationName !== IOREDIS_INSTRUMENTATION_NAME) continue;
    const config = { ...instrumentation.getConfig(), dbStatementSerializer: commandNameOnly };
    instrumentation.setConfig(config);
  }
}

/**
 * Puts every exporting span processor behind {@link RedactingSpanProcessor}, so no session or e-mail token leaves the
 * process in a span (#366). Vendure's telemetry plugin always records cache keys, and its hooks cannot be opted out of.
 */
export function withRedactedSpans(configuration: Partial<NodeSDKConfiguration>): Partial<NodeSDKConfiguration> {
  const spanProcessors = configuration.spanProcessors?.map((processor) => new RedactingSpanProcessor(processor));
  return spanProcessors === undefined ? configuration : { ...configuration, spanProcessors };
}

/** The resource every span, log and metric of this process carries. No host name: it would add a label per node. */
export function resourceAttributesOf(settings: TelemetrySettings): Record<string, string> {
  return {
    'service.name': `${SERVICE_NAMESPACE}-${settings.role}`,
    'service.namespace': SERVICE_NAMESPACE,
    'deployment.environment.name': settings.appEnv,
  };
}

/**
 * Starts the OpenTelemetry Node SDK with Vendure's instrumentations (`@vendure/telemetry-plugin`, ADR 0015):
 * traces and logs over OTLP/HTTP to `OTEL_EXPORTER_OTLP_ENDPOINT` (the SDK's exporters read it), plus a metric
 * reader for the platform gauges and the runtime metrics. The collector scrubs and samples before anything leaves
 * the node.
 */
export function startOpenTelemetry(settings: TelemetrySettings): NodeSDK {
  const configuration = getSdkConfiguration({
    config: {
      resource: resourceFromAttributes(resourceAttributesOf(settings)),
      views: [...METRIC_VIEWS],
      metricReaders: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter(),
          exportIntervalMillis: METRIC_EXPORT_INTERVAL_MS,
        }),
      ],
    },
  });
  withRedisCommandNamesOnly(configuration.instrumentations?.flat() ?? []);
  const sdk = new NodeSDK(withRedactedSpans(configuration));
  sdk.start();
  return sdk;
}
