import { type MeterProvider, metrics } from '@opentelemetry/api';

/** Every counter the intake creates and every value added to it, through an in-memory meter provider (D3418). */
export const counted: { name: string; value: number }[] = [];

// Registered when the test file loads, before the intake's counter is first taken.
metrics.setGlobalMeterProvider({
  getMeter: () => ({
    createHistogram: () => ({ record: () => undefined }),
    createCounter: (name: string) => ({
      add: (value: number) => {
        counted.push({ name, value });
      },
    }),
  }),
} as unknown as MeterProvider);
