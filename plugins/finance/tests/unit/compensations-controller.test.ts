import { randomUUID } from 'node:crypto';
import type { RequestContext } from '@vendure/core';
import { expect, it, vi } from 'vitest';
import { CompensationsController } from '../../api/dues/compensations.controller';
import type { FinanceDesk } from '../../api/finance-desk';
import type { FinanceGate } from '../../api/finance-gate';
import { CompensationListService } from '../../application/dues/compensation-list.service';
import { NamedMembers } from '../../application/named-members.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import type { FinanceCaller } from '../../domain/finance-caller';
import { compensationWorld, PAID_AT } from '../fakes/compensation-world';
import { CALLER, newRequest } from '../fakes/wallet-world';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<typeof import('@cod/plugin-tenancy')>()),
  tenantOf: () => ({ businessId: '9' }),
}));

const CTX = {} as RequestContext;

async function correcting(seesBalances: boolean) {
  const world = compensationWorld();
  await world.cases.heardLost('l1');
  const { service, firstId, walletId, wallets } = world;
  const payment = { amount: 1_500, walletId, method: 'cash', occurredAt: PAID_AT } as const;
  const { id: correctsId } = await service.receive(CALLER, firstId(), payment, newRequest());
  wallets.has(walletId, -1_000);
  const access = () => Promise.resolve({ seesBalances, holds: () => true });
  const controller = new CompensationsController(
    { require: access, requireAny: access } as unknown as FinanceGate,
    { run: (_ctx: unknown, work: (caller: FinanceCaller) => unknown) => work(CALLER) } as unknown as FinanceDesk,
    new CompensationListService(world.ports),
    service,
    new OverdraftCheck(wallets.ports),
    new NamedMembers({ namesOf: () => Promise.resolve(new Map()) }),
  );
  const correction = { kind: 'correction', correctsId, note: 'typed wrong', idempotencyKey: randomUUID() };
  const correct = (amount: number) => controller.record(CTX, firstId(), { ...correction, amount });
  return { correct, wallets };
}

it('warns that a corrected payment took the wallet below 0, the same when the request is repeated', async () => {
  const { correct, wallets } = await correcting(true);

  const first = await correct(900);

  expect(first).toEqual({ id: first.id, isOverdrawn: true });
  expect(await correct(900)).toEqual(first);
  expect(wallets.overdrawn).toHaveLength(1);
});

it('says that it did not, when the balance covers it', async () => {
  const { correct } = await correcting(true);

  expect(await correct(500)).toMatchObject({ isOverdrawn: false });
});

it('tells nothing of the balance to who may not see it', async () => {
  const { correct } = await correcting(false);

  expect(await correct(900)).not.toHaveProperty('isOverdrawn');
});
