import { type CarrierAccountCreate, type TenantScope, toBusinessId } from '@cod/shared';
import { CarrierAccountsService } from '../../application/accounts.service';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CredentialCheck } from '../../application/credential-check';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import { CarrierFieldsError } from '../../domain/errors';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { CarrierActivity } from '../../domain/ports/carrier-activity.port';
import { FAKE_FORM, FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';
import { NO_HTTP } from '../fixtures/no-http';

export const SCOPE: TenantScope = { businessId: toBusinessId('1000000000000000001') };

/** A first connection the fake carrier's form accepts. */
export const CONNECT: CarrierAccountCreate = {
  system: FAKE_SYSTEM,
  autoValidate: false,
  writeOpeningNote: true,
  openingAllowed: true,
  fields: { token: 'token-one', baseUrl: 'https://api.example.dz' },
};

/** The accounts use case over in-memory ports; `inTransaction` says whether one is open right now. */
export function accountsWorld({ experimental = false, prices = false, manualStatus = false, form = FAKE_FORM } = {}) {
  const accounts = new Map<string, CarrierAccountRecord>();
  const secrets = new Map<string, Record<string, string>>();
  const activity: CarrierActivity[] = [];
  const cleared: string[] = [];
  /** The accounts whose products at the carrier were forgotten. */
  const forgotten: string[] = [];
  /** The businesses the experimental gate was asked about. */
  const gated: string[] = [];
  const counted: string[] = [];
  const adapter = Object.assign(new FakeCarrier({ experimental, form, capabilities: { prices, manualStatus } }), {
    syncPrices: () => Promise.resolve(null),
  });
  const registry = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
  registry.register(adapter);
  const state = { inTransaction: false, inUse: false, inDoubt: 0, onTheWay: 0, isOpen: true, lastId: 100, clock: 0 };
  /** What another request commits just before the credentials' keys, or their values, are read. */
  const race = { beforeStates: () => Promise.resolve(), beforeReveal: () => Promise.resolve() };
  /** The keys asked for by each read of values, and the ones that can no longer be decrypted. */
  const revealed: string[][] = [];
  const unreadable = new Set<string>();
  const now = (): Date => new Date(Date.UTC(2026, 0, 1) + (state.clock += 1000));
  const find = (_scope: TenantScope, id: string) => Promise.resolve(accounts.get(id) ?? null);

  const service = new CarrierAccountsService({
    signals: { accountChanged: ({ action, system }) => counted.push(`${action} ${system}`) },
    experimental: {
      isOpen: ({ businessId }) => {
        gated.push(businessId);
        return Promise.resolve(state.isOpen);
      },
    },
    adapters: registry,
    check: new CredentialCheck({ credentialsChecked: () => undefined }, { timeoutMs: 1000, httpOf: NO_HTTP }),
    transactions: {
      run: async (scope, work) => {
        state.inTransaction = true;
        try {
          return await work(scope);
        } finally {
          state.inTransaction = false;
        }
      },
    },
    accounts: {
      newId: () => String((state.lastId += 1)),
      list: () => Promise.resolve([...accounts.values()]),
      find,
      lock: find,
      insert: (_scope, account) => {
        const at = now();
        accounts.set(account.id, {
          ...account,
          status: 'active',
          returnFeeHome: null,
          returnFeeDesk: null,
          credentialsVersion: 0,
          pricesSyncedAt: null,
          pricesProblem: null,
          silentSince: null,
          unansweredAt: null,
          createdAt: at,
          updatedAt: at,
        });
        return Promise.resolve();
      },
      update: (_scope, id, patch) => {
        accounts.set(id, { ...(accounts.get(id) as CarrierAccountRecord), ...patch, updatedAt: now() });
        return Promise.resolve();
      },
      note: (_scope, id, note) => {
        const account = accounts.get(id);
        if (account !== undefined) accounts.set(id, { ...account, ...note });
        return Promise.resolve(account !== undefined);
      },
      markDeleted: (_scope, id) => {
        accounts.delete(id);
        return Promise.resolve();
      },
    },
    secrets: {
      put: (_scope, id, values) => {
        secrets.set(id, { ...secrets.get(id), ...values });
        return Promise.resolve();
      },
      states: async () => {
        const { beforeStates } = race;
        race.beforeStates = () => Promise.resolve();
        await beforeStates();
        return new Map(
          [...secrets].map(([id, values]) => [
            id,
            Object.fromEntries(Object.keys(values).map((key) => [key, { isSet: true, last4: null }])),
          ]),
        );
      },
      reveal: async (_scope, id, keys) => {
        const { beforeReveal } = race;
        race.beforeReveal = () => Promise.resolve();
        await beforeReveal();
        const values = Object.entries(secrets.get(id) ?? {}).filter(([key]) => keys?.includes(key) ?? true);
        revealed.push(values.map(([key]) => key));
        const lost = values.filter(([key]) => unreadable.has(key));
        if (lost.length > 0) throw new CarrierFieldsError(lost.map(([field]) => ({ field, problem: 'required' })));
        return Object.fromEntries(values);
      },
      removeAll: (_scope, id) => {
        secrets.delete(id);
        return Promise.resolve();
      },
    },
    products: {
      removeAll: (_scope, id) => {
        forgotten.push(id);
        return Promise.resolve();
      },
    },
    members: { list: () => Promise.resolve([{ id: '7', name: 'Nadia Saidi', active: true }]) },
    usage: {
      isInUse: () => Promise.resolve(state.inUse),
      parcelsAwaitingAnswer: () => Promise.resolve(state.inDoubt),
      parcelsOnTheWay: () => Promise.resolve(state.onTheWay),
    },
    storeDefaults: {
      clear: (_scope, id) => {
        cleared.push(id);
        return Promise.resolve();
      },
    },
    activity: {
      record: (_scope, entry) => {
        activity.push(entry);
        return Promise.resolve();
      },
    },
  });
  return {
    gated,
    counted,
    service,
    adapter,
    accounts,
    secrets,
    activity,
    cleared,
    forgotten,
    state,
    race,
    revealed,
    unreadable,
  };
}
