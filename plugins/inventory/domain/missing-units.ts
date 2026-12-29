import type { MissingKind, SettlementOutcome } from '@cod/shared';
import type { Movement } from './movement-types';
import type { GoodsBack } from './ports/return-stock.port';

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

export const movementOfSettlement = ({ outcome, quantity }: UnitsToSettle): Movement => ({
  ...MOVEMENTS[outcome],
  quantity,
});
