import type { MissingKind, SettlementOutcome } from '@cod/shared';
import type { Movement } from './movement-types';
import type { GoodsBack, SettledUnits } from './ports/return-stock.port';

export type UnitsBack = Pick<GoodsBack, 'restockedQty' | 'damagedQty' | 'missingQty' | 'writtenOffQty'>;

export interface UnitsToSettle {
  readonly from: MissingKind;
  readonly outcome: SettlementOutcome;
  readonly quantity: number;
}

const OPEN = {
  missing: 'missingQty',
  'written-off': 'writtenOffQty',
} as const satisfies Record<MissingKind, keyof UnitsBack>;

const SETTLED = {
  restock: 'restockedQty',
  damaged: 'damagedQty',
  'written-off': 'writtenOffQty',
} as const satisfies Record<SettlementOutcome, keyof UnitsBack>;

const MOVEMENTS = {
  restock: { reason: 'missing_found', bucket: 'shelf', direction: 'in' },
  damaged: { reason: 'missing_damaged', bucket: 'damaged', direction: 'in' },
  'written-off': { reason: 'missing_written_off', bucket: 'carrier', direction: 'out' },
} as const satisfies Record<SettlementOutcome, Omit<Movement, 'quantity'>>;

export const openUnitsOf = (goods: UnitsBack, kind: MissingKind): number => goods[OPEN[kind]];

export function unitsAfter(
  { restockedQty, damagedQty, missingQty, writtenOffQty }: UnitsBack,
  { from, outcome, quantity }: UnitsToSettle,
): UnitsBack {
  const before: UnitsBack = { restockedQty, damagedQty, missingQty, writtenOffQty };
  const taken: UnitsBack = { ...before, [OPEN[from]]: before[OPEN[from]] - quantity };
  return { ...taken, [SETTLED[outcome]]: taken[SETTLED[outcome]] + quantity };
}

export const journalledLossOf = (settled: readonly Pick<SettledUnits, 'journalledLost'>[]): number =>
  settled.reduce((sum, { journalledLost }) => sum + journalledLost, 0);

export function lossChangeOf(
  { from, outcome, quantity }: UnitsToSettle,
  { journalledLost, isCounted }: Pick<SettledUnits, 'journalledLost' | 'isCounted'>,
): number {
  if (outcome === 'written-off') return isCounted ? quantity : 0;
  return from === 'written-off' ? 0 - Math.min(quantity, journalledLost) : 0;
}

export function movementsOfSettlement({
  outcome,
  quantity,
  journalledLost,
  isCounted,
}: Omit<SettledUnits, 'locationId' | 'shelfCounts' | 'damagedCounts'>): readonly Movement[] {
  const lossBack: Movement = { ...MOVEMENTS['written-off'], direction: 'in', quantity: -journalledLost };
  return [...(journalledLost < 0 ? [lossBack] : []), ...(isCounted ? [{ ...MOVEMENTS[outcome], quantity }] : [])];
}
