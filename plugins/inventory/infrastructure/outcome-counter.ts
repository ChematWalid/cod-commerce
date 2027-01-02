import { DomainError, quietly } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { INVENTORY_METER_NAME, type INVENTORY_METRICS } from '../domain/constants';

type MetricName = (typeof INVENTORY_METRICS)[keyof typeof INVENTORY_METRICS];

export class OutcomeCounter {
  private counter: Counter | undefined;

  constructor(
    private readonly name: MetricName,
    private readonly description: string,
  ) {}

  async around<T extends { readonly outcome: string }>(work: () => Promise<T>): Promise<T> {
    try {
      const done = await work();
      this.count(done.outcome);
      return done;
    } catch (error: unknown) {
      this.count(error instanceof DomainError ? 'refused' : 'failed');
      throw error;
    }
  }

  private count(outcome: string): void {
    quietly(() => {
      const { name, description } = this;
      this.counter ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(name, { description });
      this.counter.add(1, { outcome });
    });
  }
}
