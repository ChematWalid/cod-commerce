import { type GivenCosts, costRows, type GivenExpense } from '../../../finance/tests/fakes/cost-rows';
import {
  BUSINESS,
  type GivenCharge,
  type GivenCollection,
  type GivenDue,
  moneyRows,
  STORE,
  together,
} from '../../../finance/tests/fakes/money-rows';
import { type GoodsEnd, orderGoodsRows, returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';

export const [ORDER, UNITS, UNIT_PRICE] = ['1', 3, 1_000];
const [VARIANT, LINE, BOX_COST] = ['7', 1, 50];

export type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] | undefined ? Mutable<U>[] : T[K];
};

export interface ToldEnd {
  readonly endedAt: string;
  readonly recordedAt: string;
  correctedAt?: string;
}

export interface CameBack {
  readonly processedAt: string;
  restocked: number;
  missing: number;
  writtenOff: number;
  settledAt?: string;
  reversedAt?: string;
}

export interface ProfitWorld {
  end: { readonly kind: GoodsEnd; readonly at: string } | null;
  accepted: number | null;
  unitCost: number | null;
  filledAt?: string;
  readonly ends: ToldEnd[];
  readonly acceptancesSaidAt: string[];
  readonly returns: CameBack[];
  readonly charges: GivenCharge[];
  readonly refund: Mutable<GivenDue>;
  readonly compensation: Mutable<GivenDue>;
  collection: Mutable<GivenCollection> | null;
  readonly rent: Mutable<GivenExpense>;
  readonly tape: Mutable<GivenExpense>;
  readonly costs: Mutable<Omit<GivenCosts, 'expenses'>>;
}

const IN_STORE = { businessId: BUSINESS, storeId: STORE } as const;
const OF_PARCEL = { ...IN_STORE, parcelId: ORDER } as const;
const [endIdOf, correctionIdOf] = [(index: number) => `7${String(index)}`, (index: number) => `8${String(index)}`];

function goodsRows({ end, accepted, unitCost, filledAt, returns }: ProfitWorld): GivenRows {
  const rows = orderGoodsRows([
    {
      lines: [{ variantId: VARIANT, quantity: UNITS, ...(accepted === null ? {} : { accepted }) }],
      ...{ end: end?.kind ?? 'away', endedAt: end?.at, costs: { [VARIANT]: unitCost }, filledAt },
      cash: { total: UNITS * UNIT_PRICE },
      returns: returns.map(({ processedAt, reversedAt, restocked, missing, writtenOff }) => ({
        ...{ kind: 'after-delivery', processedAt, reversedAt },
        state: reversedAt === undefined ? 'processed' : 'reversed',
        units: [{ line: LINE, quantity: restocked + missing + writtenOff }],
        went: { [VARIANT]: { restocked, missing, writtenOff } },
      })),
    },
  ]);
  const acceptedTotal = accepted === null ? null : accepted * UNIT_PRICE;
  return {
    ...rows,
    cod_order: (rows['cod_order'] ?? []).map((order) => ({ ...order, discountTotal: 0, acceptedTotal })),
    cod_order_item: (rows['cod_order_item'] ?? []).map((item) => ({ ...item, totalPrice: UNITS * UNIT_PRICE })),
  };
}

const toldRows = ({ ends, acceptancesSaidAt, returns }: ProfitWorld): GivenRows => ({
  parcel_end: ends.map(({ endedAt, recordedAt }, index) => ({
    ...{ ...OF_PARCEL, id: endIdOf(index), codOrderId: ORDER, endedAt, recordedAt },
    afterCorrectionId: index === 0 ? null : correctionIdOf(index - 1),
  })),
  parcel_end_correction: ends.flatMap(({ correctedAt }, index) =>
    correctedAt === undefined ? [] : [{ ...OF_PARCEL, id: correctionIdOf(index), endId: endIdOf(index), correctedAt }],
  ),
  order_event: acceptancesSaidAt.map((occurredAt) => ({
    ...{ ...IN_STORE, codOrderId: ORDER, kind: 'acceptance', occurredAt },
  })),
  missing_settlement: returns.flatMap(({ settledAt }, index) =>
    settledAt === undefined ? [] : [{ ...IN_STORE, returnId: returnIdOf(ORDER, index), settledAt }],
  ),
  inventory_movement: [],
  packaging_use: [{ ...IN_STORE, codOrderId: ORDER, isWanted: true, unitCost: BOX_COST }],
});

export const profitRows = (world: ProfitWorld): GivenRows =>
  together(
    goodsRows(world),
    toldRows(world),
    moneyRows({
      collections: world.collection === null ? [] : [world.collection],
      charges: world.charges,
      dues: [world.refund, world.compensation],
    }),
    costRows({ ...world.costs, expenses: [world.rent, world.tape] }),
  );
