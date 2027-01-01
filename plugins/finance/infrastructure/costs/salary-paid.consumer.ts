import {
  type OutboxConsumer,
  OutboxConsumerRegistry,
  type OutboxDelivery,
  OutboxParkError,
} from '@cod/plugin-platform-outbox';
import { DOMAIN_EVENT_NAMES, type QueueName, salaryPaidPayloadSchema, type TenantScope } from '@cod/shared';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { BookSalaryService } from '../../application/costs/book-salary.service';
import type { PaidSalary } from '../../domain/ports/salaries.port';
import { FinanceEventSignals } from '../finance-event.signals';

export const FINANCE_SALARY_PAID_CONSUMER = 'finance-salary-paid';
const ORDER_EFFECTS_QUEUE: QueueName = 'order-effects';
const SOURCE = 'salary-paid';

function salaryOf({ topic, payload }: OutboxDelivery): PaidSalary {
  const { data } = salaryPaidPayloadSchema.safeParse(payload);
  if (data === undefined) throw new OutboxParkError(`the ${topic} delivery is malformed`);
  return { ...data, paidAt: new Date(data.paidAt) };
}

@Injectable()
export class SalaryPaidConsumer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxConsumerRegistry,
    private readonly salaries: BookSalaryService,
    private readonly signals: FinanceEventSignals,
  ) {}

  onModuleInit(): void {
    const consumer: OutboxConsumer = {
      name: FINANCE_SALARY_PAID_CONSUMER,
      topics: [DOMAIN_EVENT_NAMES.SalaryPaid],
      queue: ORDER_EFFECTS_QUEUE,
      handle: (delivery, scope) => this.handle(delivery, scope),
    };
    this.registry.register(consumer);
  }

  async handle(delivery: OutboxDelivery, scope: TenantScope): Promise<void> {
    try {
      const salary = salaryOf(delivery);
      await this.signals.handled(scope, SOURCE, await this.salaries.book(scope, salary), salary.paymentId);
    } catch (error: unknown) {
      this.signals.failed(SOURCE, delivery, error);
      throw error;
    }
  }
}
