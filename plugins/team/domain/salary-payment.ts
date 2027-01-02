import { type BusinessId, IDEMPOTENCY_KEY_MAX_LENGTH, type Snowflake, type TenantScope } from '@cod/shared';
import { InvalidInputError } from './errors';
import type { TeamMember, TeamMemberViewOptions } from './team-member';

/** One salary payment of a member, booked once per client idempotency key (D212). */
export interface SalaryPayment {
  readonly id: Snowflake;
  readonly businessId: BusinessId;
  readonly memberId: Snowflake;
  /** Whole DZD (ADR 0004), read from the member's base salary when paid. */
  readonly amount: number;
  readonly month: string;
  readonly afterPaymentId: Snowflake | null;
  readonly idempotencyKey: string;
  readonly paidByAdministratorId: number;
  readonly paidAt: Date;
}

/** What {@link createSalaryPayment} needs. */
export interface NewSalaryPaymentInput {
  readonly id: Snowflake;
  readonly scope: TenantScope;
  readonly member: Pick<TeamMember, 'id' | 'baseSalary'>;
  readonly month: string;
  readonly afterPaymentId: Snowflake | null;
  readonly idempotencyKey: string;
  readonly paidByAdministratorId: number;
  readonly now: Date;
}

/**
 * A payment of the member's current base salary.
 *
 * @throws {InvalidInputError} when the idempotency key is empty or longer than {@link IDEMPOTENCY_KEY_MAX_LENGTH}.
 */
export function createSalaryPayment(input: NewSalaryPaymentInput): SalaryPayment {
  const { idempotencyKey } = input;
  if (idempotencyKey.length === 0 || idempotencyKey.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    throw new InvalidInputError();
  }
  return {
    id: input.id,
    businessId: input.scope.businessId,
    memberId: input.member.id,
    amount: input.member.baseSalary,
    month: input.month,
    afterPaymentId: input.afterPaymentId,
    idempotencyKey,
    paidByAdministratorId: input.paidByAdministratorId,
    paidAt: input.now,
  };
}

/** A payment as the API answers it: no business id, and the amount only for who may see salaries (D6421). */
export interface SalaryPaymentView {
  readonly id: Snowflake;
  readonly memberId: Snowflake;
  /** Whole DZD (ADR 0004). */
  readonly amount?: number;
  readonly month: string;
  readonly idempotencyKey: string;
  readonly paidByAdministratorId: number;
  readonly paidAt: Date;
}

/** Copies the fields a client may see, field by field. */
export function toSalaryPaymentView(payment: SalaryPayment, options: TeamMemberViewOptions = {}): SalaryPaymentView {
  return {
    id: payment.id,
    memberId: payment.memberId,
    ...(options.canSeeSalary === true ? { amount: payment.amount } : {}),
    month: payment.month,
    idempotencyKey: payment.idempotencyKey,
    paidByAdministratorId: payment.paidByAdministratorId,
    paidAt: payment.paidAt,
  };
}

export function lastPaymentOf(payments: readonly SalaryPayment[]): SalaryPayment | undefined {
  const followed = new Set(payments.map((payment) => payment.afterPaymentId));
  return payments.find((payment) => !followed.has(payment.id));
}
