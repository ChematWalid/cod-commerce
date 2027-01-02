import { quietly } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { type Counter, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { INVENTORY_METER_NAME, INVENTORY_METRICS } from '../domain/constants';
import type { CountTelemetry } from '../domain/ports/count-telemetry.port';
import type { RecordedMovement } from '../domain/ports/movement-recorder.port';

const LOG_CONTEXT = 'Inventory';

type CountOutcome = 'asked' | 'counted' | 'left_out' | 'changed';

@Injectable()
export class CountSignals implements CountTelemetry {
  private answers: Counter | undefined;

  asked(questions: number): void {
    if (questions > 0) this.add(questions, 'asked');
  }

  changed(): void {
    this.add(1, 'changed');
  }

  answered(businessId: string, { id: movementId, item, countedShipments = [] }: RecordedMovement): void {
    if (countedShipments.length === 0) return;
    for (const { isCounted } of countedShipments) this.add(1, isCounted ? 'counted' : 'left_out');
    const ordersWhere = (told: boolean): readonly string[] =>
      countedShipments.filter(({ isCounted }) => isCounted === told).map(({ codOrderId }) => codOrderId);
    const { storeId, variantId } = item;
    const facts = { businessId, storeId, variantId, movementId };
    const orders = { countedOrderIds: ordersWhere(true), leftOutOrderIds: ordersWhere(false) };
    Logger.info(JSON.stringify({ event: 'inventory.count_answered', ...facts, ...orders }), LOG_CONTEXT);
  }

  private add(units: number, outcome: CountOutcome): void {
    quietly(() => {
      this.answers ??= metrics.getMeter(INVENTORY_METER_NAME).createCounter(INVENTORY_METRICS.countAnswers, {
        description: 'Questions of stock counts about unconfirmed parcels, and how they were answered',
      });
      this.answers.add(units, { outcome });
    });
  }
}
