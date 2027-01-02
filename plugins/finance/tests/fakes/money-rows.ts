import type { CarrierChargeKind, CollectionDifferenceCategory, DueEntryKind, DueKind } from '@cod/shared';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';

export const [BUSINESS, OTHER_BUSINESS, STORE, OTHER_STORE] = ['1', '9', '2', '3'];
export const [FROM, BEFORE] = ['2026-11-30T23:00:00.000Z', '2026-12-31T23:00:00.000Z'];
export const [IN_TIME, LATE] = ['2026-12-28T10:00:00.000Z', '2027-01-05T10:00:00.000Z'];
export const DAY = '2026-12-10';
export const AT = `${DAY}T10:00:00.000Z`;

export interface GivenCoverage {
  readonly order: string;
  readonly amount: number;
  readonly store?: string;
  readonly isUnpaid?: boolean;
  readonly releasedAt?: string;
}

export interface GivenCollection {
  readonly at?: string;
  readonly createdAt?: string;
  readonly undoneAt?: string;
  readonly isOpeningBalance?: boolean;
  readonly differences?: Readonly<Partial<Record<CollectionDifferenceCategory, number>>>;
  readonly covered?: readonly GivenCoverage[];
  readonly leftWithYou?: { readonly owed: number; readonly corrections: readonly number[]; readonly at?: string };
}

export interface GivenCharge {
  readonly kind: CarrierChargeKind;
  readonly amount: number;
  readonly at?: string;
  readonly createdAt?: string;
  readonly order?: string;
}

export interface GivenDue {
  readonly kind: DueKind;
  readonly order: string;
  readonly returnId?: string;
  readonly entries: readonly {
    readonly kind: DueEntryKind;
    readonly amount: number;
    readonly corrects?: number;
    readonly at?: string;
    readonly createdAt?: string;
  }[];
}

export interface GivenMoney {
  readonly collections?: readonly GivenCollection[];
  readonly charges?: readonly GivenCharge[];
  readonly dues?: readonly GivenDue[];
}

const coverageIdOf = (collectionId: string, index: number): string => `${collectionId}1${String(index)}`;

function collectionRows(collections: readonly GivenCollection[], businessId: string): GivenRows {
  const numbered = collections.map((one, index) => ({ ...one, id: String(index + 1) }));
  const coverage = numbered.flatMap(({ id, covered = [], undoneAt = null }) =>
    covered.map(({ order, amount, store = STORE, isUnpaid = false, releasedAt = null }, index) => ({
      ...{ businessId, storeId: store, id: coverageIdOf(id, index), collectionId: id, codOrderId: order },
      ...{ amount, isUnpaid, releasedAt, undoneAt: releasedAt === null ? undoneAt : null },
    })),
  );
  return {
    carrier_collection: numbered.map(({ id, at = AT, createdAt = at, undoneAt = null, isOpeningBalance = false }) => ({
      ...{ businessId, id, createdAt, occurredAt: at, undoneAt, isOpeningBalance },
    })),
    carrier_collection_difference: numbered.flatMap(({ id, differences = {} }) =>
      Object.entries(differences).map(([category, amount], index) => ({
        ...{ businessId, id: `${id}${String(index)}`, collectionId: id, category, amount },
      })),
    ),
    carrier_collection_order: coverage,
    carrier_charge_entry: numbered.flatMap(({ id, covered = [], leftWithYou }) => {
      if (leftWithYou === undefined) return [];
      const { owed, corrections, at: createdAt = IN_TIME } = leftWithYou;
      const about = { businessId, storeId: covered[0]?.store ?? STORE, codOrderId: covered[0]?.order };
      const owedId = `${id}90`;
      return [
        { ...about, id: owedId, kind: 'payout-owed-back', amount: owed, coverageId: coverageIdOf(id, 0), createdAt },
        ...corrections.map((amount, index) => ({
          ...{ ...about, id: `${id}9${String(index + 1)}`, kind: 'payout-owed-back-correction', amount, createdAt },
          aboutEntryId: owedId,
        })),
      ];
    }),
  };
}

const chargeRows = (charges: readonly GivenCharge[], businessId: string) =>
  charges.map(({ kind, amount, at = AT, createdAt = at, order = '5' }, index) => ({
    ...{ businessId, storeId: STORE, id: String(5_000 + index), kind, amount, codOrderId: order },
    ...{ occurredAt: at, createdAt },
  }));

function dueRows(dues: readonly GivenDue[], businessId: string): GivenRows {
  const numbered = dues.map((due, index) => ({ ...due, id: String(index + 1) }));
  return {
    finance_due: numbered.map(({ id, kind, order, returnId = null }) => ({
      ...{ businessId, storeId: STORE, id, kind, codOrderId: order, returnId },
    })),
    finance_due_entry: numbered.flatMap(({ id: dueId, entries }) =>
      entries.map(({ kind, amount, corrects, at = AT, createdAt = at }, index) => ({
        ...{ businessId, storeId: STORE, id: `${dueId}0${String(index)}`, dueId, kind, amount, occurredAt: at },
        ...{ createdAt, correctsId: corrects === undefined ? null : `${dueId}0${String(corrects)}` },
      })),
    ),
  };
}

export function moneyRows({ collections = [], charges = [], dues = [] }: GivenMoney, businessId = BUSINESS): GivenRows {
  const ofCollections = collectionRows(collections, businessId);
  const entries = [...(ofCollections['carrier_charge_entry'] ?? []), ...chargeRows(charges, businessId)];
  return { ...ofCollections, ...dueRows(dues, businessId), carrier_charge_entry: entries };
}

export const together = (...given: readonly GivenRows[]): GivenRows => {
  const tables = new Set(given.flatMap((rows) => Object.keys(rows)));
  return Object.fromEntries([...tables].map((table) => [table, given.flatMap((rows) => rows[table] ?? [])]));
};
