import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { CustomerBanCheck } from '../../api/customer-ban-check';
import type { CustomerCallers } from '../../api/customer-callers';
import { CustomerBlockService, type CustomerBlockPorts } from '../../application/customer-block.service';
import type { BanAuthority, CustomerCaller } from '../../domain/customer-reach';
import { A, aCaller, S1, S2 } from '../fakes/customer-records';

const coversAll = (authority: BanAuthority): boolean =>
  [authority.manage, authority.viewPhone].every((granted) =>
    authority.businessStores.every((store) => granted.includes(store)),
  );

/** A block service whose only live port is spam's ban authority; the order page's check never writes. */
const blocks = new CustomerBlockService({
  bans: { mayBan: coversAll },
} as unknown as CustomerBlockPorts);

/** The check over a caller resolver answering `caller` for any request. */
function checkFor(caller: CustomerCaller): CustomerBanCheck {
  const callers = { of: () => Promise.resolve(caller) } as unknown as CustomerCallers;
  return new CustomerBanCheck(callers, blocks);
}

const requestScope: TenantScope = new RequestTenantScope({} as RequestContext, A.businessId);
const SPAM_EVERYWHERE = { spamManage: [S1, S2], viewPhone: [S1, S2] };

describe("the order page's ban capability (D4306, D4707)", () => {
  it('answers true where the caller may block: customers manage on the store and spam ban authority', async () => {
    // Arrange
    const check = checkFor(aCaller({ manage: [S1], ...SPAM_EVERYWHERE }));

    // Act
    const answers = [await check.canBan(requestScope, S1), await check.canBan(requestScope, S2)];

    // Assert
    expect(answers).toEqual([true, false]);
  });

  it('answers false without spam ban authority on every store, or without customers manage', async () => {
    // Arrange
    const noSpam = checkFor(aCaller({ manage: [S1, S2], spamManage: [S1], viewPhone: [S1, S2] }));
    const noManage = checkFor(aCaller({ view: [S1, S2], ...SPAM_EVERYWHERE }));

    // Act
    const answers = [await noSpam.canBan(requestScope, S1), await noManage.canBan(requestScope, S1)];

    // Assert
    expect(answers).toEqual([false, false]);
  });

  it('answers false for a scope made outside a request', async () => {
    // Arrange
    const check = checkFor(aCaller({ manage: [S1, S2], ...SPAM_EVERYWHERE }));

    // Act and assert
    expect(await check.canBan(A, S1)).toBe(false);
  });
});
