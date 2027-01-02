import { FINANCE_DEFAULTS } from '@cod/shared';
import type { ChargePorts } from '../../application/charges/charge-ports';
import { type ChargeEntry, type NewCharge, type OpenCharges } from '../../domain/charges/charge';
import type { CorrectedChargeFacts } from '../../domain/ports/charge-signals.port';
import { walletWorld } from './wallet-world';

export interface FakeCarrier {
  readonly isDeleted: boolean;
  readonly home: number | null;
  readonly desk: number | null;
}

const NO_FEE: FakeCarrier = { isDeleted: false, home: null, desk: null };

export function chargeWorld() {
  const wallets = walletWorld();
  const { nextId } = wallets.ports;
  const carriers = new Map<string, FakeCarrier>();
  const entries: (ChargeEntry & Pick<NewCharge, 'collectionId' | 'coverageId' | 'dueEntryId'>)[] = [];
  const locked: string[] = [];
  const corrections: CorrectedChargeFacts[] = [];
  const settings = { id: '900', returnFee: FINANCE_DEFAULTS.returnFee };

  const addCarrier = (fees: Partial<FakeCarrier> = {}): string => {
    const id = nextId();
    carriers.set(id, { ...NO_FEE, ...fees });
    return id;
  };
  const append = (charge: NewCharge): string => {
    const id = nextId();
    const about = { storeId: null, codOrderId: null, parcelId: null, aboutEntryId: null, actorId: null, note: null };
    const { actorId, ...facts } = charge;
    entries.push({ ...about, ...facts, actorId: actorId === undefined ? null : String(actorId), id });
    return id;
  };
  const amountsOf = (carrierAccountId: string): readonly number[] =>
    entries.filter((entry) => entry.carrierAccountId === carrierAccountId).map(({ amount }) => amount);
  const openOf = (carrierAccountId: string): bigint =>
    amountsOf(carrierAccountId).reduce((sum, amount) => sum + BigInt(amount), 0n);

  const chargesOf = (carrierAccountId: string): OpenCharges => ({
    ...{ amount: openOf(carrierAccountId), entryCount: amountsOf(carrierAccountId).length },
  });
  const madeAt = ({ kind, aboutEntryId, occurredAt }: ChargeEntry): Date =>
    (kind === 'undo' ? entries.find(({ id }) => id === aboutEntryId)?.occurredAt : undefined) ?? occurredAt;
  const onDay = (carrierAccountId: string, day: Date): number =>
    entries
      .filter((entry) => entry.carrierAccountId === carrierAccountId && madeAt(entry) < day)
      .reduce((sum, { amount }) => sum + amount, 0);
  const isUndone = (entryId: string): boolean =>
    entries.some(({ kind, aboutEntryId }) => kind === 'undo' && aboutEntryId === entryId);

  const ports: ChargePorts = {
    keys: wallets.ports.keys,
    ledger: wallets.ports.ledger,
    activity: wallets.ports.activity,
    carriers: {
      named: (_scope, id) => {
        const carrier = carriers.get(id);
        return Promise.resolve(carrier === undefined ? null : { name: `C${id}`, isDeleted: carrier.isDeleted });
      },
      exists: (_scope, id) => Promise.resolve(carriers.has(id)),
      returnFeeOf: (_scope, id, type) => Promise.resolve(carriers.get(id)?.[type] ?? null),
    },
    lock: {
      hold: (_tx, id) => {
        locked.push(id);
        return Promise.resolve();
      },
    },
    charges: {
      append: (_tx, charge) => Promise.resolve(append(charge)),
      open: (_scope, id) => Promise.resolve(chargesOf(id)),
      onDay: (_scope, id, day) => Promise.resolve(onDay(id, day)),
      hasPaidInCash: (_scope, carrierId) =>
        Promise.resolve(
          entries.some(
            ({ kind, carrierAccountId, id }) =>
              kind === 'paid-in-cash' && carrierAccountId === carrierId && !isUndone(id),
          ),
        ),
      openByCarrier: () => Promise.resolve(new Map([...carriers.keys()].map((id) => [id, chargesOf(id)]))),
      ofCollection: () => Promise.reject(new Error('the world of the collections knows their charges')),
      find: (_scope, carrierAccountId, id) =>
        Promise.resolve(
          entries.find((entry) => entry.carrierAccountId === carrierAccountId && entry.id === id) ?? null,
        ),
      ofDueEntry: (_scope, id) => Promise.resolve(entries.find(({ dueEntryId }) => dueEntryId === id) ?? null),
      about: (_scope, id) => Promise.resolve(entries.filter(({ aboutEntryId }) => aboutEntryId === id)),
      newestFirst: (_scope, id, { limit }) =>
        Promise.resolve(
          entries
            .filter(({ carrierAccountId }) => carrierAccountId === id)
            .reverse()
            .slice(0, limit),
        ),
    },
    signals: { corrected: (_tx, facts) => Promise.resolve(void corrections.push(facts)) },
    settings: {
      returnFee: () => Promise.resolve(settings.returnFee),
      saveReturnFee: (_tx, returnFee) => {
        settings.returnFee = returnFee;
        return Promise.resolve(settings.id);
      },
      hasNoFixedCosts: () => Promise.resolve(false),
      saveNoFixedCosts: () => Promise.resolve(settings.id),
      forgetNoFixedCosts: () => Promise.resolve(),
    },
  };

  const owes = (carrierAccountId: string, amount: number): string =>
    append({ carrierAccountId, kind: 'return-fee', amount, occurredAt: new Date('2026-12-20T10:00:00Z') });

  return { wallets, ports, addCarrier, carriers, entries, openOf, chargesOf, owes, locked, corrections };
}
