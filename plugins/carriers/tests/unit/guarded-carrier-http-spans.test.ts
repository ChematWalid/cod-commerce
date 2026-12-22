import * as https from 'node:https';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardedCarrierHttp } from '../../infrastructure/guarded-carrier-http';

vi.mock('node:dns/promises', () => ({ lookup: () => Promise.reject(new Error('no DNS in tests')) }));

const TARGET = 'https://api.example.dz/v1/synthetic-path-token?token=synthetic-query-token';
const HTTP_INSTRUMENTATION = '@opentelemetry/instrumentation-http';

/** The server's own telemetry packages: what matters is what its real instrumentation records. */
const serverRequire = createRequire(join(__dirname, '../../../../apps/server/package.json'));

interface Exporter {
  getFinishedSpans(): readonly { readonly attributes: Readonly<Record<string, unknown>> }[];
  reset(): void;
}
interface Instrumentation {
  readonly instrumentationName: string;
  setTracerProvider(provider: unknown): void;
  enable(): void;
  disable(): void;
}
interface TelemetrySdk {
  readonly node: { readonly NodeTracerProvider: new (options: object) => { register(): void } };
  readonly tracing: {
    readonly InMemorySpanExporter: new () => Exporter;
    readonly SimpleSpanProcessor: new (exporter: Exporter) => object;
  };
}

let spans: Exporter;

beforeAll(() => {
  const { node, tracing } = serverRequire('@opentelemetry/sdk-node') as TelemetrySdk;
  const { getDefaultInstrumentations } = serverRequire('@vendure/telemetry-plugin/preload') as {
    readonly getDefaultInstrumentations: () => (Instrumentation | Instrumentation[])[];
  };
  spans = new tracing.InMemorySpanExporter();
  const provider = new node.NodeTracerProvider({ spanProcessors: [new tracing.SimpleSpanProcessor(spans)] });
  provider.register();
  for (const instrumentation of getDefaultInstrumentations().flat()) {
    instrumentation.disable();
    if (instrumentation.instrumentationName !== HTTP_INSTRUMENTATION) continue;
    instrumentation.setTracerProvider(provider);
    instrumentation.enable();
  }
  // The instrumentation patches `https` when it is next required; ES imports see it after the sync.
  serverRequire('https');
  syncBuiltinESMExports();
});

beforeEach(() => {
  spans.reset();
});

describe('guardedCarrierHttp and tracing', () => {
  it('would leak the URL into a span through a plain request', async () => {
    // Arrange
    const request = https.request(TARGET, {
      lookup: (_hostname, _options, callback) => {
        callback(new Error('no DNS in tests'), '', 0);
      },
    });
    const failed = new Promise((resolve) => request.on('error', resolve));

    // Act
    request.end();
    await failed;

    // Assert
    expect(spans.getFinishedSpans().map(({ attributes }) => attributes['url.full'])).toEqual([TARGET]);
    expect(request.getHeader('traceparent')).toBeDefined();
  });

  it('leaves no span of a carrier call, so no credential in its URL reaches one', async () => {
    // Arrange
    const http = guardedCarrierHttp(AbortSignal.timeout(5_000));

    // Act
    const call = http.request(TARGET, { method: 'GET', headers: { authorization: 'synthetic' } });

    // Assert
    await expect(call).rejects.toMatchObject({ code: 'carriers.unavailable' });
    expect(spans.getFinishedSpans()).toEqual([]);
  });
});
