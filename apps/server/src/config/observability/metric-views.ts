import { createDenyListAttributesProcessor, type ViewOptions } from '@opentelemetry/sdk-metrics';

/**
 * How the SDK reshapes instrumentation metrics. The outgoing request metric labels every point with the server's host,
 * and a merchant chooses that host for some carriers and for link imports: unbounded series, and a merchant's value in
 * the metrics (ADR 0015 "Cardinality rule"). The spans keep it.
 */
export const METRIC_VIEWS: readonly ViewOptions[] = [
  {
    instrumentName: 'http.client.request.duration',
    attributesProcessors: [createDenyListAttributesProcessor(['server.address'])],
  },
];
