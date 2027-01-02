import type { EveryStorePermissions } from '@cod/plugin-tenancy';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import type { TeamRequestActors } from '../../api/actor-of';
import { MemberActions, type MemberActionUseCases } from '../../api/member-actions';
import { SalaryPayers } from '../../api/salary-payers';
import type { ListOrderManagersService } from '../../application/list-order-managers.service';

const CTX = {} as RequestContext;

const payersHolding = (...held: readonly string[]): SalaryPayers =>
  new SalaryPayers({
    heldOf: (_ctx: RequestContext, keys: readonly string[]) =>
      Promise.resolve(new Set(keys.filter((key) => held.includes(key)))),
  } as unknown as EveryStorePermissions);

describe('who may pay a salary (D6365)', () => {
  it.each([
    ['team.salaries.pay on every live store', ['team.salaries.pay'], true],
    ['only the other salary permissions', ['team.salaries.view', 'team.salaries.edit'], false],
    ['nothing', [], false],
  ])('answers for a caller with %s', async (_label, held, may) => {
    // Act
    const answer = await payersHolding(...held).mayPay(CTX);

    // Assert
    expect(answer).toBe(may);
  });

  it('is asked before the input, the caller or the member is read, and refuses like any missing right', async () => {
    // Arrange
    const actorOf = vi.fn();
    const pay = vi.fn();
    const actions = new MemberActions(
      { payer: { pay } } as unknown as MemberActionUseCases,
      {} as ListOrderManagersService,
      { actorOf } as unknown as TeamRequestActors,
      payersHolding(),
    );

    // Act
    const refused = actions.pay(CTX, 'not an id', 'not a body');

    // Assert
    await expect(refused).rejects.toBeInstanceOf(ForbiddenError);
    expect(actorOf).not.toHaveBeenCalled();
    expect(pay).not.toHaveBeenCalled();
  });
});
