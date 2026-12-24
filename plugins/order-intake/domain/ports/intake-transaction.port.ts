import type { IntakeScope } from '../intake';
import type { OperationContext } from './operation-context.port';

/** The open intake transaction: its context for every port call, and the two advisory locks it takes (D3405). */
export interface IntakeTx {
  /** The transaction's own context: pass it to every port call inside the work. */
  readonly ctx: OperationContext;
  /** Serialises intakes of one quote hash in the business; held until the transaction ends. */
  lockQuote(quoteHash: string): Promise<void>;
  /** Serialises intakes of one buyer phone in the store; held until the transaction ends. */
  lockBuyer(phoneE164: string): Promise<void>;
}

/**
 * One tenant transaction for the intake (ADR 0002): everything in `work` commits or rolls back together. `work` runs
 * again after a lock conflict (D5118), so it writes to the database only.
 */
export interface IntakeTransactionPort {
  run<T>(ctx: OperationContext, scope: IntakeScope, work: (tx: IntakeTx) => Promise<T>): Promise<T>;
}
