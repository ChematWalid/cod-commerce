import { type CarrierAccountCreate, type TenantScope, toBusinessId } from '@cod/shared';
import { CarrierAccountsService } from '../../application/accounts.service';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CredentialCheck } from '../../application/credential-check';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { CarrierActivity } from '../../domain/ports/carrier-activity.port';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';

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
export function accountsWorld() {
  const accounts = new Map<string, CarrierAccountRecord>();
  const secrets = new Map<string, Record<string, string>>();
  const activity: CarrierActivity[] = [];
  const cleared: string[] = [];
  const adapter = new FakeCarrier();
  const registry = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
  registry.register(adapter);
  const state = { inTransaction: false, inUse: false, lastId: 100, clock: 0 };
  /** What another request commits just before the credentials are read. */
  const race = { beforeReveal: () => Promise.resolve() };
  const now = (): Date => new Date(Date.UTC(2026, 0, 1) + (state.clock += 1000));
  const find = (_scope: TenantScope, id: string) => Promise.resolve(accounts.get(id) ?? null);

  const service = new CarrierAccountsService({
    adapters: registry,
    check: new CredentialCheck({ credentialsChecked: () => undefined }, 1000),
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
          createdAt: at,
          updatedAt: at,
        });
        return Promise.resolve();
      },
      update: (_scope, id, patch) => {
        accounts.set(id, { ...(accounts.get(id) as CarrierAccountRecord), ...patch, updatedAt: now() });
        return Promise.resolve();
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
      states: () =>
        Promise.resolve(
          new Map(
            [...secrets].map(([id, values]) => [
              id,
              Object.fromEntries(Object.keys(values).map((key) => [key, { isSet: true, last4: null }])),
            ]),
          ),
        ),
      reveal: async (_scope, id) => {
        const { beforeReveal } = race;
        race.beforeReveal = () => Promise.resolve();
        await beforeReveal();
        return secrets.get(id) ?? {};
      },
      removeAll: (_scope, id) => {
        secrets.delete(id);
        return Promise.resolve();
      },
    },
    members: { list: () => Promise.resolve([{ id: '7', name: 'Nadia Saidi', active: true }]) },
    usage: { isInUse: () => Promise.resolve(state.inUse) },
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
  return { service, adapter, accounts, secrets, activity, cleared, state, race };
}
