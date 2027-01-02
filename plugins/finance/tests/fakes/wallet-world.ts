import { type BusinessId, toBusinessId } from '@cod/shared';
import type { WalletDeskPorts } from '../../application/wallets/wallet-desk-ports';
import { IdempotencyKeyReusedError } from '../../domain/errors';
import type { FinanceCaller } from '../../domain/finance-caller';
import type { LedgerFilter, SalaryDay } from '../../domain/ports/ledger-reads.port';
import type { OverdrawnWallet } from '../../domain/ports/wallet-signals.port';
import { CAPITAL_TYPES, type LedgerEntry, SALARY_TYPES } from '../../domain/wallets/ledger-types';
import type { WalletSums } from '../../domain/wallets/totals';
import { correctable, postable, type Wallet } from '../../domain/wallets/wallet';

export const BUSINESS: BusinessId = toBusinessId('9');
export const CALLER: FinanceCaller = { scope: { businessId: BUSINESS }, actorId: 3 };

type PostedEntry = LedgerEntry & { readonly id: string };

const signedAs = ({ direction }: LedgerFilter, amount: number): boolean =>
  direction === undefined || (direction === 'in' ? amount > 0 : amount < 0);

const matches = (filter: LedgerFilter, { walletId, type, amount }: LedgerEntry): boolean =>
  (filter.walletIds?.includes(walletId) ?? true) && (filter.types?.includes(type) ?? true) && signedAs(filter, amount);

const sumOf = (amounts: readonly number[]): bigint => amounts.reduce((sum, amount) => sum + BigInt(amount), 0n);

export function walletWorld() {
  let lastId = 100;
  const nextId = (): string => String((lastId += 1));
  const wallets = new Map<string, Wallet>();
  const entries: PostedEntry[] = [];
  const claims = new Map<string, { bodyHash: string | null; resultId: string | null }>();
  const activity: [string, string][] = [];
  const activityNotes: (string | undefined)[] = [];
  const overdrawn: OverdrawnWallet[] = [];
  const locks: [readonly string[], string][] = [];
  const used = new Set<string>();

  const add = (change: Partial<Wallet> = {}): string => {
    const id = nextId();
    wallets.set(id, { id, name: `W${id}`, currency: 'DZD', isDefault: false, archivedAt: null, ...change });
    return id;
  };
  const walletOf = (id: string): Wallet => {
    const wallet = wallets.get(id);
    if (wallet === undefined) throw new Error(`no wallet ${id}`);
    return wallet;
  };
  const post = (entry: LedgerEntry, checked = postable): string => {
    const id = nextId();
    entries.push({ ...checked(entry, walletOf(entry.walletId)), id });
    return id;
  };
  const amountsOf = (id: string, filter: LedgerFilter = {}): readonly number[] =>
    entries.filter((entry) => entry.walletId === id && matches(filter, entry)).map(({ amount }) => amount);
  const balanceOf = (id: string): bigint => sumOf(amountsOf(id));
  const sumsOf = (walletId: string): WalletSums => {
    const capital = amountsOf(walletId, { types: CAPITAL_TYPES });
    return { walletId, balance: balanceOf(walletId), capital: capital.length === 0 ? null : sumOf(capital) };
  };
  const flowOf = (walletId: string, filter: LedgerFilter) => {
    const amounts = amountsOf(walletId, filter);
    const [plus, minus] = [amounts.filter((amount) => amount > 0), amounts.filter((amount) => amount < 0)];
    return { walletId, in: sumOf(plus), out: -sumOf(minus) };
  };

  const ports: WalletDeskPorts = {
    nextId,
    wallets: {
      ensureDefault: () => {
        const found = [...wallets.values()].find(({ isDefault }) => isDefault);
        return Promise.resolve(found ?? walletOf(add({ name: null, isDefault: true })));
      },
      lock: (_tx, ids, mode) => {
        locks.push([ids, mode]);
        return Promise.resolve([...wallets.values()].filter(({ id }) => ids.includes(id)));
      },
      all: () => Promise.resolve([...wallets.values()]),
      insert: (_tx, wallet) => Promise.resolve(add(wallet)),
      change: (_tx, id, change) => {
        wallets.set(id, { ...walletOf(id), ...change });
        return Promise.resolve();
      },
    },
    ledger: {
      postToOpenWallet: (_tx, entry) => Promise.resolve().then(() => post(entry)),
      postCorrection: (_tx, entry) => Promise.resolve().then(() => post(entry, correctable)),
      walletOfGroup: (_scope, group) =>
        Promise.resolve(entries.find(({ groupId }) => groupId === group)?.walletId ?? ''),
      walletOfEntry: (_scope, entryId, at) =>
        Promise.resolve(
          entries.find(({ id, occurredAt }) => id === entryId && occurredAt.getTime() === at.getTime())?.walletId ?? '',
        ),
      balances: (_scope, ids = [...wallets.keys()]) =>
        Promise.resolve(new Map(ids.filter((id) => amountsOf(id).length > 0).map((id) => [id, sumsOf(id)]))),
    },
    reads: {
      newestFirst: (_scope, filter, { limit }) =>
        Promise.resolve(
          entries
            .filter((entry) => matches(filter, entry))
            .reverse()
            .slice(0, limit)
            .map(({ id, occurredAt, walletId, type, amount, currency, groupId = null }) => ({
              ...{ id, occurredAt, walletId, type, amount, currency },
              ...{ groupId, storeId: null, codOrderId: null, carrierAccountId: null },
              ...{ itemName: null, quantity: null, actorId: null, note: null },
            })),
        ),
      purchaseTimes: (_scope, ids) =>
        Promise.resolve(
          new Map(
            entries
              .filter(({ id, type }) => type === 'stock-purchase' && ids.includes(id))
              .map(({ id, occurredAt }) => [id, occurredAt]),
          ),
        ),
      salaryDays: (_scope, { walletIds }) => {
        const days = new Map<string, SalaryDay>();
        for (const entry of entries.filter((one) => matches({ walletIds, types: SALARY_TYPES }, one))) {
          const { walletId, currency, occurredAt, amount } = entry;
          const day = occurredAt.toISOString().slice(0, 'YYYY-MM-DD'.length);
          const key = `${walletId} ${day}`;
          days.set(key, { walletId, currency, day, amount: (days.get(key)?.amount ?? 0n) + BigInt(amount) });
        }
        return Promise.resolve([...days.values()]);
      },
      flows: (_scope, filter) =>
        Promise.resolve(
          [...wallets.keys()].filter((id) => amountsOf(id, filter).length > 0).map((id) => flowOf(id, filter)),
        ),
    },
    keys: {
      claim: (_tx, key, bodyHash = '') => {
        const claimed = claims.get(key);
        if (claimed === undefined) claims.set(key, { bodyHash, resultId: null });
        if (claimed !== undefined && claimed.bodyHash !== bodyHash) {
          return Promise.reject(new IdempotencyKeyReusedError());
        }
        return Promise.resolve({ isNew: claimed === undefined, resultId: claimed?.resultId ?? null });
      },
      resultOf: (_tx, key) => Promise.resolve(claims.get(key)?.resultId ?? null),
      settle: (_tx, key, resultId) => {
        claims.set(key, { bodyHash: claims.get(key)?.bodyHash ?? null, resultId });
        return Promise.resolve();
      },
    },
    uses: { isInUse: (_tx, id) => Promise.resolve(used.has(id)) },
    activity: {
      record: (_caller, change, id, about) => {
        activity.push([change, id]);
        activityNotes.push(about?.note);
        return Promise.resolve();
      },
    },
    signals: {
      overdrawn: (wallet) => {
        overdrawn.push(wallet);
      },
    },
  };

  const has = (walletId: string, amount: number): string =>
    post({ walletId, type: 'add-cash', amount, currency: walletOf(walletId).currency, occurredAt: new Date(0) });

  return { ports, add, has, walletOf, balanceOf, entries, activity, activityNotes, overdrawn, locks, used };
}

let requests = 0;
export const newRequest = () => ({ key: `key-${String((requests += 1))}`, bodyHash: 'body' });
