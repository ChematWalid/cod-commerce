import { context, trace } from '@opentelemetry/api';
import { node, tracing } from '@opentelemetry/sdk-node';
import type { Middleware } from '@vendure/core';
import { getDefaultInstrumentations } from '@vendure/telemetry-plugin/preload';

/**
 * Records the spans production's Express instrumentation makes. Import this module before `@vendure/core`: the
 * instrumentation patches Express as it loads, as the preload `src/config/otel.ts` does for the real server.
 */
const exporter = new tracing.InMemorySpanExporter();
const provider = new node.NodeTracerProvider({ spanProcessors: [new tracing.SimpleSpanProcessor(exporter)] });
provider.register();

for (const instrumentation of getDefaultInstrumentations().flat()) {
  if (instrumentation.instrumentationName === '@opentelemetry/instrumentation-express') {
    instrumentation.setTracerProvider(provider);
    instrumentation.enable();
  } else {
    instrumentation.disable();
  }
}

/** Express layers get a span only inside a request span; the HTTP instrumentation, not started here, makes it. */
export const requestSpanMiddleware: Middleware = {
  route: '/',
  beforeListen: true,
  handler: (_req: unknown, _res: unknown, next: () => void) => {
    const span = trace.getTracer('e2e').startSpan('request');
    context.with(trace.setSpan(context.active(), span), next);
    span.end();
  },
};

export const recordedSpans = exporter;
