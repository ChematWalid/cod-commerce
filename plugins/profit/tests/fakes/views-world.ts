import { costRows } from '../../../finance/tests/fakes/cost-rows';
import {
  type GivenCharge,
  type GivenCoverage,
  type GivenDue,
  moneyRows,
  STORE,
  together,
} from '../../../finance/tests/fakes/money-rows';
import { OTHER_STORE, returnIdOf } from '../../../inventory/tests/fakes/order-goods-rows';
import type { GivenRows } from '../../../order-intake/tests/integration/given-rows-kit';
import { type ViewLine, type ViewOrder, type ViewReturn, viewRows } from './view-rows';

type UpTo = (most: number) => number;

export const PRODUCTS = [11, 12, 13, 21, 22] as const;
const PRODUCTS_OF: Readonly<Record<string, readonly (number | null)[]>> = {
  [STORE]: [11, 12, 13, null],
  [OTHER_STORE]: [21, 22],
};
const [VARIANTS, ADS, WILAYAS] = [
  ['7', '8'],
  ['ad-1', 'ad-2', undefined],
  ['16', '31', '09'],
] as const;
const ENDS = ['delivered', 'delivered', 'delivered', 'marked-delivered', 'returned', 'lost', 'away'] as const;
const RETURN_STATES = ['processed', 'processed', 'processed', 'reversed', 'open', 'void'] as const;
const ORDERS = 14;

const reached = ({ end }: ViewOrder): boolean => end === 'delivered' || end === 'marked-delivered';
const oneOf = <T>(upTo: UpTo, [first, ...others]: readonly [T, ...T[]]): T =>
  [first, ...others][upTo(others.length)] ?? first;

function lineOf(upTo: UpTo, storeId: string): ViewLine {
  const quantity = 1 + upTo(2);
  const products = PRODUCTS_OF[storeId] ?? [];
  return {
    ...{ variantId: oneOf(upTo, VARIANTS), quantity, isPacked: upTo(3) === 0, worth: upTo(4) * 333 * quantity },
    product: products[upTo(products.length - 1)] ?? null,
    ...(upTo(3) === 0 ? { accepted: upTo(quantity) } : {}),
  };
}

function returnOf(upTo: UpTo, order: ViewOrder, exchangedFor?: string): ViewReturn {
  const state = oneOf(upTo, RETURN_STATES);
  const units = order.lines.map(({ quantity }, index) => ({ line: index + 1, quantity: 1 + upTo(quantity - 1) }));
  const expected = new Map<string, number>();
  for (const [index, { variantId }] of order.lines.entries()) {
    expected.set(variantId, (expected.get(variantId) ?? 0) + (units[index]?.quantity ?? 0));
  }
  const went = [...expected].map(([variantId, count]) => {
    const restocked = upTo(count);
    const [damaged, missing] = [upTo(count - restocked), upTo(1)];
    const left = count - restocked - damaged;
    return [variantId, { restocked, damaged, missing: missing * left, writtenOff: (1 - missing) * left }] as const;
  });
  const hasArrived = state === 'processed' || state === 'reversed';
  return {
    ...{ kind: exchangedFor === undefined ? 'after-delivery' : 'exchange', state, units, exchangedFor },
    went: hasArrived ? Object.fromEntries(went) : {},
  };
}

function ordersOf(upTo: UpTo): ViewOrder[] {
  const orders: ViewOrder[] = [];
  for (let index = 0; index < ORDERS; index += 1) {
    const earlier = orders[upTo(index)];
    const earlierId = earlier === undefined ? undefined : String(orders.indexOf(earlier) + 1);
    const isExchange = earlier !== undefined && upTo(2) === 0;
    const isFound = earlier !== undefined && !isExchange && upTo(7) === 0;
    const storeId = isExchange || isFound ? (earlier.storeId ?? STORE) : oneOf(upTo, [STORE, STORE, OTHER_STORE]);
    const costs = { '7': upTo(5) === 0 ? null : 700, '8': 300 };
    orders.push({
      ...{ storeId, costs, end: oneOf(upTo, ENDS), wilaya: oneOf(upTo, WILAYAS), adId: oneOf(upTo, ADS) },
      lines: Array.from({ length: 1 + upTo(2) }, () => lineOf(upTo, storeId)),
      ...{ exchangeOf: isExchange ? earlierId : undefined, foundFor: isFound ? earlierId : undefined },
      cash: { returnedCash: upTo(1) * 400, ...(isExchange ? { exchangeCredit: upTo(4) * 700 } : {}) },
      isSpam: upTo(9) === 0,
    });
  }
  return orders;
}

const withReturns = (upTo: UpTo, orders: readonly ViewOrder[]): ViewOrder[] =>
  orders.map((order, index) => {
    const exchanges = orders.flatMap(({ exchangeOf }, at) =>
      exchangeOf === String(index + 1) ? [String(at + 1)] : [],
    );
    const own = reached(order) && upTo(2) === 0 ? [returnOf(upTo, order)] : [];
    return { ...order, returns: [...exchanges.map((id) => returnOf(upTo, order, id)), ...own] };
  });

function moneyOf(upTo: UpTo, orders: readonly ViewOrder[]): GivenRows {
  const covered: GivenCoverage[] = [];
  const [charges, dues]: [GivenCharge[], GivenDue[]] = [[], []];
  const paid = (amount: number): GivenDue['entries'] => [
    { kind: 'payment', amount },
    { kind: 'correction', amount: 60, corrects: 0 },
  ];
  for (const [index, order] of orders.entries()) {
    const id = String(index + 1);
    if (reached(order)) covered.push({ order: id, amount: 900, store: order.storeId, isUnpaid: upTo(3) === 0 });
    if (order.end === 'returned') charges.push({ kind: 'return-fee', amount: 200 + upTo(99), order: id });
    if (order.end === 'lost') dues.push({ kind: 'carrier-compensation', order: id, entries: paid(1_501) });
    if (order.exchangeOf !== undefined && reached(order)) {
      dues.push({ kind: 'buyer-refund', order: id, entries: paid(700 + upTo(99)) });
    }
    for (const [at, { kind, state }] of (order.returns ?? []).entries()) {
      if (kind === 'exchange' || (state !== 'processed' && state !== 'reversed')) continue;
      dues.push({ kind: 'buyer-refund', order: id, returnId: returnIdOf(id, at), entries: paid(800 + upTo(99)) });
    }
  }
  return moneyRows({
    collections: [{ differences: { 'delivery-fees': -1_001, other: -40 }, covered }],
    ...{ charges, dues },
  });
}

const spending = (upTo: UpTo): GivenRows => {
  const spentOn = '2026-12-12';
  const once = (amount: number) => ({ entries: [{ dueOn: spentOn, amount }] });
  const perOrder = { schedule: 'per-order', amounts: [{ validFrom: '2026-01-01', amount: 51 }] } as const;
  return costRows({
    expenses: [
      { ...once(20_000 + upTo(99)) },
      { ...once(3_001), storeId: STORE },
      { ...once(501), storeId: STORE, productId: 11 },
      perOrder,
      { ...perOrder, storeId: OTHER_STORE, productId: 21 },
    ],
    salaries: [{ dueOn: spentOn, amount: 30_000 }],
    spends: [
      { spentOn, amount: 1_000 },
      { spentOn, amount: 401, storeId: OTHER_STORE },
      { spentOn, amount: 302, storeId: STORE, productId: 11 },
      { spentOn, amount: 2_003, storeId: STORE, productId: 11, adId: 'ad-1' },
      { spentOn, amount: 704, storeId: STORE, productId: 12, adId: 'ad-9' },
    ],
  });
};

const stolen = (upTo: UpTo): GivenRows => ({
  inventory_movement: [13, null, 22].map((productId) => ({
    ...{ businessId: '1', storeId: productId === 22 ? OTHER_STORE : STORE, bucket: 'shelf', reason: 'theft_or_loss' },
    ...{ direction: 'out', quantity: 1 + upTo(2), unitCost: upTo(3) === 0 ? null : 450, productId },
    recordedAt: '2026-12-15T10:00:00.000Z',
  })),
});

const IN_THEIR_STORE = ['carrier_charge_entry', 'finance_due', 'finance_due_entry'];

export function viewsWorld(upTo: UpTo): GivenRows {
  const orders = withReturns(upTo, ordersOf(upTo));
  const rows = together(viewRows(orders), moneyOf(upTo, orders), spending(upTo), stolen(upTo));
  const storeOf = (codOrderId: unknown): string => orders[Number(codOrderId) - 1]?.storeId ?? STORE;
  const orderOfDue = new Map((rows['finance_due'] ?? []).map((due) => [due['id'], due['codOrderId']]));
  const moved = IN_THEIR_STORE.map((table) => [
    table,
    (rows[table] ?? []).map((row) => ({
      ...{ ...row, storeId: storeOf(row['codOrderId'] ?? orderOfDue.get(row['dueId'])) },
    })),
  ]);
  return { ...rows, ...(Object.fromEntries(moved) as GivenRows) };
}
