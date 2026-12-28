import { PLATFORM_CURRENCY_CODE } from '@cod/shared';
import type { NewCollection } from '../../domain/collections/collection';
import { NothingToCollectError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import { requireOpen } from '../../domain/wallets/wallet';
import { lockWallet } from '../wallets/wallet-desk-ports';
import type { CollectionPorts } from './collection-ports';

type Draft = Omit<NewCollection, 'actorId' | 'createdAt'>;

async function settleCharges({ charges }: CollectionPorts, { scope }: FinanceCaller, id: string, saved: NewCollection) {
  if (saved.charges === 0) return;
  const { carrierAccountId, createdAt, actorId, note } = saved;
  await charges.append(scope, {
    ...{ carrierAccountId, kind: 'settled-by-collection', amount: -saved.charges, occurredAt: createdAt },
    ...{ collectionId: id, actorId, note },
  });
}

async function payIntoWallet(
  { wallets, ledger }: CollectionPorts,
  { scope }: FinanceCaller,
  id: string,
  { walletId, receivedAmount, carrierAccountId, createdAt, actorId, note }: NewCollection,
) {
  if (walletId === null) return;
  requireOpen(await lockWallet(wallets, scope, walletId, 'share'), PLATFORM_CURRENCY_CODE);
  if (receivedAmount === 0) return;
  await ledger.postToOpenWallet(scope, {
    ...{ walletId, type: 'carrier-payout', amount: receivedAmount, currency: PLATFORM_CURRENCY_CODE },
    ...{ occurredAt: createdAt, groupId: id, carrierAccountId, actorId, note },
  });
}

export async function saveCollection(ports: CollectionPorts, caller: FinanceCaller, draft: Draft): Promise<string> {
  const { orders, charges, receivedAmount, walletId, isOpeningBalance, carrierAccountId, difference } = draft;
  if (orders.length === 0 && charges === 0 && receivedAmount === 0) throw new NothingToCollectError();
  const { scope, actorId } = caller;
  const saved: NewCollection = { ...draft, actorId, createdAt: new Date() };
  const id = await ports.collections.insert(scope, saved);
  await ports.cash.mark(
    scope,
    orders.map((order) => order.id),
    walletId === null ? 'paid' : 'withdrawn',
  );
  await settleCharges(ports, caller, id, saved);
  await payIntoWallet(ports, caller, id, saved);
  await ports.events.recorded(scope, id, saved);
  await ports.activity.record(caller, isOpeningBalance ? 'opening-balance-recorded' : 'collection-recorded', id);
  await ports.signals.done(scope, isOpeningBalance ? 'opening-balance' : 'recorded', {
    ...{ collectionId: id, carrierAccountId, walletId, orderCount: orders.length, receivedAmount, difference },
  });
  return id;
}
