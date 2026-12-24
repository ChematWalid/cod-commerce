import { InMemoryMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { AggregationTemporality } from '@opentelemetry/sdk-metrics';
import { describe, expect, it } from 'vitest';
import { METRIC_VIEWS } from '../../src/config/observability/metric-views';

describe('METRIC_VIEWS', () => {
  it('drops the server host from the outgoing request metric and keeps the rest', async () => {
    // Arrange
    const exporter = new InMemoryMetricExporter(AggregationTemporality.CUMULATIVE);
    const reader = new PeriodicExportingMetricReader({ exporter });
    const provider = new MeterProvider({ views: [...METRIC_VIEWS], readers: [reader] });
    const histogram = provider.getMeter('test').createHistogram('http.client.request.duration', { unit: 's' });

    // Act
    histogram.record(1, { 'server.address': 'carrier.example.dz', 'http.request.method': 'GET' });
    await provider.forceFlush();

    // Assert
    const points = exporter
      .getMetrics()
      .flatMap(({ scopeMetrics }) =>
        scopeMetrics.flatMap(({ metrics }) => metrics.flatMap(({ dataPoints }) => dataPoints.map((p) => p.attributes))),
      );
    expect(points).toEqual([{ 'http.request.method': 'GET' }]);
    await provider.shutdown();
  });
});
