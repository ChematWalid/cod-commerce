import {
  type SavedSpamRule,
  type SpamRuleDraft,
  type StoreId,
  type TenantScope,
  toBusinessId,
  toStoreId,
} from '@cod/shared';
import type { SpamCaller } from '../../application/held-orders.service';
import type { SpamRuleStore } from '../../application/ports/spam-rules.port';
import { SpamRulesService } from '../../application/spam-rules.service';

export const SCOPE: TenantScope = { businessId: toBusinessId('9101') };
export const S1 = toStoreId('9201');
export const S2 = toStoreId('9202');
export const DRAFT: SpamRuleDraft = {
  name: 'Big orders in Algiers',
  enabled: true,
  action: 'spam',
  conditions: [{ field: 'quantity', op: 'gte', value: 5 }],
};

/** In-memory rules of two stores; `locks` records every store lock taken, `inTx` whether a transaction was open. */
function memoryRules() {
  type Row = SpamRuleDraft & { id: string; position: number; storeId: StoreId; savedAt: number };
  const rows: Row[] = [];
  const state = { locks: [] as StoreId[], inTx: false, next: 1, clock: 0 };
  const ofStore = (storeId: StoreId) =>
    rows.filter((row) => row.storeId === storeId).sort((left, right) => left.position - right.position);
  const viewOf = ({ id, name, enabled, action, conditions, position, savedAt }: Row): SavedSpamRule => ({
    id,
    name,
    enabled,
    action,
    conditions,
    position,
    updatedAt: new Date(savedAt).toISOString(),
  });
  const store: SpamRuleStore = {
    list: (_scope, storeId) => Promise.resolve(ofStore(storeId).map(viewOf)),
    stamp: (_scope, storeId) => Promise.resolve(JSON.stringify(ofStore(storeId))),
    insert: (_scope, storeId, draft, position) => {
      const row = { ...draft, id: String(state.next++), position, storeId, savedAt: (state.clock += 1) };
      rows.push(row);
      return Promise.resolve(viewOf(row));
    },
    update: (_scope, storeId, id, change) => {
      const row = rows.find((candidate) => candidate.id === id && candidate.storeId === storeId);
      if (row === undefined) return Promise.resolve(null);
      Object.assign(row, change, { savedAt: (state.clock += 1) });
      return Promise.resolve(viewOf(row));
    },
    delete: (_scope, storeId, id) => {
      const index = rows.findIndex((candidate) => candidate.id === id && candidate.storeId === storeId);
      if (index >= 0) rows.splice(index, 1);
      return Promise.resolve(index >= 0);
    },
    setPositions: (_scope, storeId, ids) => {
      ids.forEach((id, position) => {
        const row = rows.find((candidate) => candidate.id === id && candidate.storeId === storeId);
        if (row !== undefined) row.position = position;
      });
      return Promise.resolve();
    },
  };
  return { store, state };
}

export const callerOf = (reach: Partial<SpamCaller['reach']> = {}): SpamCaller => ({
  scope: SCOPE,
  activeStoreId: S1,
  reach: { businessStores: [S1, S2], view: [S1, S2], manage: [S1, S2], viewPhone: [S1, S2], ...reach },
});

export function serviceOf() {
  const { store, state } = memoryRules();
  const service = new SpamRulesService({
    rules: store,
    lock: {
      lockStore: (_tx, storeId) => {
        if (!state.inTx) return Promise.reject(new Error('lock outside a transaction'));
        state.locks.push(storeId);
        return Promise.resolve();
      },
    },
    transactions: {
      run: async (scope, work) => {
        state.inTx = true;
        try {
          return await work(scope);
        } finally {
          state.inTx = false;
        }
      },
    },
  });
  return { service, state, store };
}

export const refOf = (storeId: string, { id, updatedAt }: SavedSpamRule) => ({
  storeId,
  id,
  expectedUpdatedAt: updatedAt,
});
