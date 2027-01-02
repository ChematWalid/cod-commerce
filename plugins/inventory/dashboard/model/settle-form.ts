import {
  INVENTORY_ERROR_CODES,
  type LocationView,
  type MissingKind,
  SETTLEMENT_OUTCOMES,
  type SettlementOutcome,
  type SettleMissingBody,
  settleMissingBodySchema,
} from '@cod/shared';
import { InventoryApiError } from './errors';
import { atLocation } from './locations';
import { typedNumberOf } from './numbers';

export interface SettleForm {
  readonly outcome: SettlementOutcome | null;
  readonly units: string | null;
  readonly note: string;
}

export interface OpenUnits {
  readonly from: MissingKind;
  readonly units: number;
  readonly isStoreArchived: boolean;
}

export interface SettleErrors {
  readonly outcome?: string;
  readonly units?: string;
}

export const FIRST_SETTLE_FORM: SettleForm = { outcome: null, units: null, note: '' };

export const shownUnitsOf = (form: SettleForm, open: OpenUnits): string => form.units ?? String(open.units);

export const asksLocation = (
  { outcome }: Pick<SettleForm, 'outcome'>,
  { isStoreArchived }: Pick<OpenUnits, 'isStoreArchived'>,
): boolean => outcome === 'restock' && !isStoreArchived;

export function settleBodyOf(form: SettleForm, open: OpenUnits, location?: LocationView): SettleMissingBody | null {
  const settlement = {
    from: open.from,
    outcome: form.outcome,
    quantity: typedNumberOf(shownUnitsOf(form, open)),
    seen: open.units,
    note: form.note.trim() === '' ? undefined : form.note,
  };
  const parsed = settleMissingBodySchema.safeParse(
    atLocation(settlement, asksLocation(form, open) ? location : undefined),
  );
  return parsed.success ? parsed.data : null;
}

export const outcomesOf = (from: MissingKind): readonly SettlementOutcome[] =>
  SETTLEMENT_OUTCOMES.filter(
    (outcome) => settleBodyOf({ ...FIRST_SETTLE_FORM, outcome }, { from, units: 1, isStoreArchived: false }) !== null,
  );

function unitsErrorOf(form: SettleForm, open: OpenUnits): string | undefined {
  const typed = typedNumberOf(shownUnitsOf(form, open));
  if (typeof typed !== 'number' || typed === 0) return 'inventory.units-needed';
  return typed > open.units ? 'inventory.settle-too-many' : undefined;
}

export const settleErrorsOf = (form: SettleForm, open: OpenUnits): SettleErrors => ({
  outcome: form.outcome === null ? 'inventory.settle-choose' : undefined,
  units: unitsErrorOf(form, open),
});

const isCountChanged = (error: unknown): boolean =>
  error instanceof InventoryApiError && error.code === INVENTORY_ERROR_CODES.MISSING_CHANGED;

interface CountedUnits {
  readonly seen: number;
  readonly listed: number | undefined;
}

export const unitsToSettle = ({ seen, listed }: CountedUnits, lastError: unknown): number | undefined =>
  isCountChanged(lastError) ? listed : seen;
