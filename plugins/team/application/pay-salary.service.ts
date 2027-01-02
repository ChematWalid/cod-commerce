import { ACTIVITY_ACTIONS, BUSINESS_TIME_ZONE, dayOf, payableMonths, type Snowflake } from '@cod/shared';
import { InvalidInputError, MemberNotActiveError, SalaryAlreadyPaidError, SalaryNotSetError } from '../domain/errors';
import type { OperationContext } from '../domain/ports/operation-context';
import {
  createSalaryPayment,
  lastPaymentOf,
  type SalaryPaymentView,
  toSalaryPaymentView,
} from '../domain/salary-payment';
import { assertNotSelf } from '../domain/self-action';
import type { TeamActor } from '../domain/team-actor';
import type { TeamMemberViewOptions } from '../domain/team-member';
import type { MemberActionPorts } from './member-action-ports';
import { recordAction } from './member-change';
import { administratorOf, liveMemberInReach, lockedMemberInReach } from './member-in-reach';

export interface PaySalaryRequest {
  readonly id: Snowflake;
  readonly idempotencyKey: string;
  readonly month?: string | null | undefined;
  readonly afterPaymentId?: Snowflake | null | undefined;
}

export interface SalaryMonthQuery {
  readonly id: Snowflake;
  readonly month: string;
}

function payableMonthOf({ month }: PaySalaryRequest, now: Date): string {
  const payable = payableMonths(dayOf(now, BUSINESS_TIME_ZONE));
  const paid = month ?? payable[0];
  if (paid === undefined || !payable.includes(paid)) throw new InvalidInputError();
  return paid;
}

/**
 * "Pay salary": books one payment of the member's base salary per client key and announces it for the ledger (D212).
 * No finance row is written here; P6.S4 books `SalaryPaid`.
 */
export class PaySalaryService {
  constructor(private readonly ports: MemberActionPorts) {}

  /**
   * Under the business lock and the member's row lock, pays the base salary read now. A key already used for the
   * member answers its first payment and publishes nothing; `SalaryPaid` is written to the outbox in the same
   * transaction as the payment (D222), so subscribers see it only once committed.
   *
   * @throws {InvalidInputError} for an empty or too long idempotency key.
   * @throws {MemberNotFoundError} for no such member or one out of the actor's reach (D211).
   * @throws {SelfActionError} for the actor's own member row.
   * @throws {MemberNotActiveError} for an invited or deactivated member.
   * @throws {SalaryAlreadyPaidError} when the month's last payment is not the one the payer says they pay after.
   */
  async pay(
    ctx: OperationContext,
    actor: TeamActor,
    request: PaySalaryRequest,
    view: TeamMemberViewOptions = {},
  ): Promise<SalaryPaymentView> {
    const payment = await this.ports.transaction.run(ctx, actor.scope, async (transactional) => {
      await this.ports.lock.acquire(transactional, actor.scope);
      return this.payIn(transactional, actor, request);
    });
    return toSalaryPaymentView(payment, view);
  }

  async lastOfMonth(
    ctx: OperationContext,
    actor: TeamActor,
    { id, month }: SalaryMonthQuery,
    view: TeamMemberViewOptions = {},
  ): Promise<SalaryPaymentView | null> {
    const { member } = await liveMemberInReach(this.ports, ctx, actor, id);
    const last = lastPaymentOf(await this.ports.salaries.ofMonth(ctx, actor.scope, member.id, month));
    return last === undefined ? null : toSalaryPaymentView(last, view);
  }

  private async payIn(ctx: OperationContext, actor: TeamActor, request: PaySalaryRequest) {
    const { salaries, salaryPaid, ids, clock } = this.ports;
    const { id, idempotencyKey, afterPaymentId = null } = request;
    const now = clock.now();
    const { member } = await lockedMemberInReach(this.ports, ctx, actor, id);
    assertNotSelf(actor.administratorId, member);
    const payment = createSalaryPayment({
      id: ids.next(),
      scope: actor.scope,
      member,
      month: payableMonthOf(request, now),
      afterPaymentId,
      idempotencyKey,
      paidByAdministratorId: actor.administratorId,
      now,
    });
    const booked = await salaries.findByIdempotencyKey(ctx, actor.scope, member.id, idempotencyKey);
    if (booked !== undefined) return booked;
    if (member.status !== 'active') throw new MemberNotActiveError();
    if (member.baseSalary === 0) throw new SalaryNotSetError();
    const last = lastPaymentOf(await salaries.ofMonth(ctx, actor.scope, member.id, payment.month));
    if ((last?.id ?? null) !== afterPaymentId) throw new SalaryAlreadyPaidError();
    await salaries.insert(ctx, actor.scope, payment);
    await salaryPaid.publish(ctx, actor.scope, payment, administratorOf(member));
    await recordAction(this.ports, ctx, actor, {
      member,
      action: ACTIVITY_ACTIONS.SALARY_PAID,
      summary: 'Salary paid',
      changedFields: [],
    });
    return payment;
  }
}
