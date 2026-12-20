import { type StoreId, type TenantScope, toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import type {
  CustomerActivity,
  CustomerExportFilesPort,
  CustomerReadStore,
  CustomerRows,
} from '../../application/ports/customers-api.port';
import type { CustomerExportCell } from '../../domain/customer-export';
import type { CustomerCaller, CustomerReach } from '../../domain/customer-reach';
import type { CustomerQuery, CustomerRecord } from '../../domain/customer-record';

export const S1: StoreId = toStoreId(toSnowflake('9601'));
export const S2: StoreId = toStoreId(toSnowflake('9602'));
export const A: TenantScope = { businessId: toBusinessId('9611') };

/** A customer row with plausible counters; `overrides` wins. */
export const aRecord = (overrides: Partial<CustomerRecord> = {}): CustomerRecord => ({
  id: '7001',
  phoneE164: '+213555123411',
  name: 'Amina',
  wilayaCode: '16',
  communeOns: 1601,
  ordersCount: 3,
  inProgressCount: 1,
  deliveredCount: 1,
  returnedCount: 1,
  canceledCount: 0,
  spent: 4500,
  firstOrderAt: new Date('2026-11-01T10:00:00Z'),
  lastOrderAt: new Date('2026-12-01T10:00:00Z'),
  lastReturnedAt: new Date('2026-11-20T10:00:00Z'),
  storeIds: [S1],
  internalNote: '',
  isBanned: false,
  banReason: null,
  bannedAt: null,
  ...overrides,
});

/** A caller of business A holding each key on the stores given; both stores are the business's. */
export function aCaller(grants: Partial<Omit<CustomerReach, 'businessStores'>> = {}): CustomerCaller {
  return {
    scope: A,
    reach: { businessStores: [S1, S2], view: [], manage: [], viewPhone: [], spamManage: [], spamView: [], ...grants },
  };
}

/** A read store answering `rows`, recording every query it was asked; an activity log recording its rows. */
export function listWorld(rows: readonly CustomerRecord[] = [aRecord()], total = rows.length) {
  const queries: { query: CustomerQuery; offset: number; limit: number }[] = [];
  const activity: CustomerActivity[] = [];
  const notes = new Map<string, string>();
  const customers: CustomerReadStore = {
    page(_scope, query, offset, limit): Promise<CustomerRows> {
      queries.push({ query, offset, limit });
      return Promise.resolve({ rows: rows.slice(0, limit), total });
    },
    findById: (_scope, id) => Promise.resolve(rows.find((row) => row.id === id) ?? null),
    standingsOf: (_scope, phones) => Promise.resolve(rows.filter((row) => phones.includes(row.phoneE164))),
    writeNote(_scope, id, note) {
      notes.set(id, note);
      return Promise.resolve(rows.some((row) => row.id === id));
    },
  };
  const log = {
    record(_scope: TenantScope, row: CustomerActivity): Promise<void> {
      activity.push(row);
      return Promise.resolve();
    },
  };
  const written: { format: string; header: readonly string[]; rows: readonly (readonly CustomerExportCell[])[] }[] = [];
  const files: CustomerExportFilesPort = {
    write(format, header, fileRows) {
      written.push({ format, header, rows: fileRows });
      return Promise.resolve({ bytes: new Uint8Array([1]), contentType: `type/${format}`, extension: format });
    },
  };
  return { customers, activity: log, files, queries, recorded: activity, notes, written };
}
