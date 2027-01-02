import { ACTIVITY_ACTIONS, TEAM_ERROR_CODES, teamMemberActivityDiffSchema } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PaySalaryService } from '../../application/pay-salary.service';
import { scopeA } from '../support/builders';
import {
  activeMember,
  inactiveMember,
  managerOfA,
  type MemberActionWorld,
  memberActionWorld,
  pendingMember,
} from '../fakes/member-action-world';

const MEMBER = 30;
let world: MemberActionWorld;
let service: PaySalaryService;

beforeEach(() => {
  world = memberActionWorld();
  service = new PaySalaryService(world.ports);
});

describe('PaySalaryService.pay', () => {
  it('pays the base salary read at pay time and publishes the same amount once', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER, undefined, { baseSalary: 38_000 });
    await world.members.update(world.ctx, scopeA, member.id, { baseSalary: 41_000 });

    // Act
    const payment = await service.pay(
      world.ctx,
      managerOfA,
      { id: member.id, idempotencyKey: 'click-1' },
      { canSeeSalary: true },
    );

    // Assert
    expect(payment).toMatchObject({ memberId: member.id, amount: 41_000, paidByAdministratorId: 2 });
    expect(world.salaries.rows).toHaveLength(1);
    expect(world.salaryPaid.published).toEqual([world.salaries.rows[0]]);
    expect(world.salaryPaid.recipients).toEqual([MEMBER]);
    const [row] = world.activity.rows;
    expect(row?.action).toBe(ACTIVITY_ACTIONS.SALARY_PAID);
    expect(teamMemberActivityDiffSchema.parse(row?.diff)).toEqual({
      memberId: member.id,
      displayName: 'Amina Bensalem',
      changedFields: [],
    });
  });

  it('answers a repeated idempotency key with the first payment and publishes nothing (D212)', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    const first = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Act
    const again = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Assert
    expect(again).toEqual(first);
    expect(world.salaries.rows).toHaveLength(1);
    expect(world.salaryPaid.published).toHaveLength(1);
    expect(world.activity.rows).toHaveLength(1);
  });

  it('books a second payment of a month made after the first one on purpose', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    const first = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Act
    const again = { id: member.id, idempotencyKey: 'click-2', afterPaymentId: first.id };
    await service.pay(world.ctx, managerOfA, again);

    // Assert
    expect(world.salaryPaid.published).toHaveLength(2);
  });

  it('refuses a second payment of a month that does not name the first', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Act
    const again = service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-2' });

    // Assert
    await expect(again).rejects.toMatchObject({ code: TEAM_ERROR_CODES.SALARY_ALREADY_PAID });
    expect(world.salaries.rows).toHaveLength(1);
    expect(world.salaryPaid.published).toHaveLength(1);
  });

  it('books one of two deliberate payments made after the same one', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    const first = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });
    const payAgain = (idempotencyKey: string) =>
      service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey, afterPaymentId: first.id });

    // Act
    const second = await payAgain('click-2');
    const third = payAgain('click-3');

    // Assert
    await expect(third).rejects.toMatchObject({ code: TEAM_ERROR_CODES.SALARY_ALREADY_PAID });
    const last = await service.lastOfMonth(world.ctx, managerOfA, { id: member.id, month: '2026-11' });
    expect(last?.id).toBe(second.id);
  });

  it('pays another month freely, and the current one when none is named', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    const october = { id: member.id, idempotencyKey: 'click-1', month: '2026-10' };
    await service.pay(world.ctx, managerOfA, october);
    await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-2' });

    // Assert
    expect(world.salaries.rows.map((row) => row.month)).toEqual(['2026-10', '2026-11']);
  });

  it.each(['2026-12', '2025-11'])('refuses the month %s, later than now or a year ago', async (month) => {
    const member = await activeMember(world, MEMBER);

    const pay = service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1', month });

    await expect(pay).rejects.toMatchObject({ code: TEAM_ERROR_CODES.INVALID_INPUT });
  });

  it('refuses to pay an invited or a deactivated member', async () => {
    // Arrange
    const invited = await pendingMember(world);
    const inactive = await inactiveMember(world, MEMBER);

    // Act
    const payInvited = service.pay(world.ctx, managerOfA, { id: invited.id, idempotencyKey: 'click-1' });
    const payInactive = service.pay(world.ctx, managerOfA, { id: inactive.id, idempotencyKey: 'click-1' });

    // Assert
    await expect(payInvited).rejects.toMatchObject({ code: TEAM_ERROR_CODES.NOT_ACTIVE });
    await expect(payInactive).rejects.toMatchObject({ code: TEAM_ERROR_CODES.NOT_ACTIVE });
    expect(world.salaryPaid.published).toEqual([]);
  });

  it('refuses a self payment (D212)', async () => {
    // Arrange
    const self = await activeMember(world, managerOfA.administratorId);

    // Act
    const pay = service.pay(world.ctx, managerOfA, { id: self.id, idempotencyKey: 'click-1' });

    // Assert
    await expect(pay).rejects.toMatchObject({ code: TEAM_ERROR_CODES.SELF_ACTION });
    expect(world.salaries.rows).toEqual([]);
  });

  it('refuses an empty or too long idempotency key', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);

    // Act
    const empty = service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: '' });
    const long = service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'k'.repeat(65) });

    // Assert
    await expect(empty).rejects.toMatchObject({ code: TEAM_ERROR_CODES.INVALID_INPUT });
    await expect(long).rejects.toMatchObject({ code: TEAM_ERROR_CODES.INVALID_INPUT });
  });

  it('reads the member under a row lock, after the business lock', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    const locked: string[] = [];
    const findForUpdate = world.members.findForUpdate.bind(world.members);
    world.members.findForUpdate = (ctx, scope, id) => {
      locked.push(id);
      world.log.push('findForUpdate');
      return findForUpdate(ctx, scope, id);
    };

    // Act
    await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Assert
    expect(locked).toEqual([member.id]);
    expect(world.log.indexOf('lock:101')).toBeLessThan(world.log.indexOf('findForUpdate'));
  });

  it('answers no amount to a payer who may not see salaries, on the first click and on a repeat', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER, undefined, { baseSalary: 38_000 });

    // Act
    const first = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });
    const again = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Assert
    expect(first).not.toHaveProperty('amount');
    expect(again).not.toHaveProperty('amount');
    expect(world.salaries.rows[0]?.amount).toBe(38_000);
  });

  it('refuses to pay a salary of 0 and books nothing', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER, undefined, { baseSalary: 0 });

    // Act
    const pay = service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Assert
    await expect(pay).rejects.toMatchObject({ code: TEAM_ERROR_CODES.SALARY_NOT_SET });
    expect(world.salaries.rows).toEqual([]);
    expect(world.salaryPaid.published).toEqual([]);
    expect(world.activity.rows).toEqual([]);
  });

  it('answers a repeated key with its payment even after the salary was set to 0', async () => {
    // Arrange
    const member = await activeMember(world, MEMBER);
    const first = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });
    await world.members.update(world.ctx, scopeA, member.id, { baseSalary: 0 });

    // Act
    const again = await service.pay(world.ctx, managerOfA, { id: member.id, idempotencyKey: 'click-1' });

    // Assert
    expect(again).toEqual(first);
  });
});
