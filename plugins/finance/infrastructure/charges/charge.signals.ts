import type { TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { EventBus, Logger, type RequestContext, VendureEvent } from '@vendure/core';
import type { ChargeSignals, CorrectedChargeFacts } from '../../domain/ports/charge-signals.port';
import { contextOf } from '../scope-context';

const LOG_CONTEXT = 'Finance';

class ChargeCorrectedEvent extends VendureEvent {
  constructor(
    readonly ctx: RequestContext,
    readonly businessId: string,
    readonly facts: CorrectedChargeFacts,
  ) {
    super();
  }
}

@Injectable()
export class ChargeLog implements ChargeSignals, OnApplicationBootstrap {
  constructor(private readonly events: EventBus) {}

  onApplicationBootstrap(): void {
    this.events.ofType(ChargeCorrectedEvent).subscribe(({ businessId, facts }) => {
      Logger.info(JSON.stringify({ event: 'finance.charge.corrected', businessId, ...facts }), LOG_CONTEXT);
    });
  }

  async corrected(tx: TenantScope, facts: CorrectedChargeFacts): Promise<void> {
    await this.events.publish(new ChargeCorrectedEvent(contextOf(tx), tx.businessId, facts));
  }
}
