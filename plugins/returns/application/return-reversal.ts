import type { TenantScope } from '@cod/shared';
import type { ReturnEvents } from '../domain/ports/return-processing.port';
import type { OpenReturnSignals, StaffMove } from '../domain/ports/returned-orders.port';
import type { ReturnedStock } from '../domain/ports/returned-stock.port';
import type { ReturnRecord } from '../domain/ports/returns-store.port';
import type { ReturnSettlement } from './return-settlement';

export interface ReturnReversalPorts {
  readonly events: Pick<ReturnEvents, 'reversed'>;
  readonly stock: Pick<ReturnedStock, 'reversed'>;
  readonly signals: Pick<OpenReturnSignals, 'reversed'>;
  readonly now: () => Date;
}

/** Why a processed return never happened: the end that was corrected, or null when what the buyer kept was. */
export interface ReversalCause {
  readonly endId: string | null;
  readonly staff: StaffMove | null;
}

/** Undoes processed returns. Stock is the last lock taken, so its part is asked for on its own, once. */
export class ReturnReversal {
  constructor(
    private readonly ports: ReturnReversalPorts,
    private readonly settlement: Pick<ReturnSettlement, 'move'>,
  ) {}

  async reverse(tx: TenantScope, record: ReturnRecord, { endId, staff }: ReversalCause): Promise<ReturnRecord> {
    const reversed = await this.settlement.move(tx, record, { state: 'reversed' }, staff);
    await this.ports.events.reversed(tx, { record: reversed, endId, at: this.ports.now() });
    await this.ports.signals.reversed(tx, reversed);
    return reversed;
  }

  async takeBackStock(tx: TenantScope, reversed: readonly ReturnRecord[], endId: string | null): Promise<void> {
    const at = this.ports.now();
    await this.ports.stock.reversed(
      tx,
      reversed.map(({ id, codOrderId, storeId }) => ({ returnId: id, codOrderId, storeId, endId, at })),
    );
  }
}
