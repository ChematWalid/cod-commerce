import type { Snowflake, TenantScope } from '@cod/shared';
import type { SalaryPayment } from '../salary-payment';
import type { OperationContext } from './operation-context';

/** Where salary payments are kept, confined to `scope.businessId`. */
export interface SalaryPaymentRepositoryPort {
  /**
   * Stores a payment; rejects a second one of the member under the same idempotency key (D212), a second first payment
   * of a month, and a second payment after the same one.
   */
  insert(ctx: OperationContext, scope: TenantScope, payment: SalaryPayment): Promise<void>;

  /** The member's payment booked under `idempotencyKey`, or `undefined`. */
  findByIdempotencyKey(
    ctx: OperationContext,
    scope: TenantScope,
    memberId: Snowflake,
    idempotencyKey: string,
  ): Promise<SalaryPayment | undefined>;

  ofMonth(
    ctx: OperationContext,
    scope: TenantScope,
    memberId: Snowflake,
    month: string,
  ): Promise<readonly SalaryPayment[]>;
}
