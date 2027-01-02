import {
  ACCEPTANCE_ERROR_CODES,
  type AcceptanceForm,
  type AcceptanceQuote,
  type AcceptanceUnit,
  type ContradictedReturn,
  normalizeForSearch,
  type recordAcceptanceBodySchema,
  returnedUnitIdOf,
  type UndoneStockMove,
  wholeNumberOf,
} from '@cod/shared';
import type { z } from 'zod';
import { codeOf, errorMessageIdOf, FORBIDDEN_MESSAGE_ID } from '../../model/api-error';
import { ACCEPTANCE_FORBIDDEN_MESSAGE_ID } from '../../model/return-messages';
import { CORRECT_ACCEPTANCE_PERMISSION_KEY, RECORD_ACCEPTANCE_PERMISSION_KEY } from '../constants';
import type { PickedUnits, Picks } from './line-picks';

export type RecordBody = z.input<typeof recordAcceptanceBodySchema>;

export function lacksAcceptanceKey(
  held: ReadonlySet<string>,
  { acceptanceId }: Pick<AcceptanceForm, 'acceptanceId'>,
): boolean {
  const isAnswered = held.size > 0;
  return (
    isAnswered &&
    !held.has(acceptanceId === null ? RECORD_ACCEPTANCE_PERMISSION_KEY : CORRECT_ACCEPTANCE_PERMISSION_KEY)
  );
}

export const isReadForbidden = (error: unknown): boolean =>
  [FORBIDDEN_MESSAGE_ID, ACCEPTANCE_FORBIDDEN_MESSAGE_ID].includes(errorMessageIdOf(error));

export interface TypedAcceptance {
  readonly asks: AcceptanceForm['asks'] | null;
  readonly kept: Picks;
  readonly cash: string | null;
  readonly reason: string;
}

export type AcceptanceDraft = Pick<TypedAcceptance, 'kept' | 'reason'> & { readonly cash: string };

export const NOTHING_TYPED: TypedAcceptance = { asks: null, kept: {}, cash: null, reason: '' };

const fittingOf = ({ asks }: AcceptanceForm, typed: TypedAcceptance): TypedAcceptance =>
  typed.asks === asks ? typed : { ...NOTHING_TYPED, asks, reason: typed.reason };

export const typedOver = (
  form: AcceptanceForm,
  typed: TypedAcceptance,
  update: Partial<AcceptanceDraft>,
): TypedAcceptance => ({ ...fittingOf(form, typed), ...update });

export function draftOf(form: AcceptanceForm, typed: TypedAcceptance): AcceptanceDraft {
  const { kept, cash, reason } = fittingOf(form, typed);
  const quantityOf = (unit: AcceptanceUnit): number => {
    const own = kept[returnedUnitIdOf(unit)];
    return own !== undefined && own <= unit.ordered ? own : unit.kept;
  };
  return {
    kept: Object.fromEntries(form.units.map((unit) => [returnedUnitIdOf(unit), quantityOf(unit)])),
    cash: cash ?? (form.cash === null || isBackUnpaid(form) ? '' : String(form.cash)),
    reason,
  };
}

export const keptUnitsOf = ({ asks, units }: AcceptanceForm, { kept }: AcceptanceDraft): PickedUnits[] =>
  asks === 'cash-only'
    ? []
    : units.map((unit) => ({
        ...{ itemId: unit.itemId, componentId: unit.componentId },
        quantity: kept[returnedUnitIdOf(unit)] ?? unit.kept,
      }));

export const refusedCountOf = (form: AcceptanceForm, draft: AcceptanceDraft): number =>
  keptUnitsOf(form, draft).reduce((sum, { quantity }, at) => sum + (form.units[at]?.ordered ?? 0) - quantity, 0);

const keptNothing = (form: AcceptanceForm, draft: AcceptanceDraft): boolean =>
  keptUnitsOf(form, draft).every(({ quantity }) => quantity === 0);

export const isCorrection = ({ acceptanceId }: AcceptanceForm): boolean => acceptanceId !== null;

const isBackUnpaid = ({ asks, cash }: AcceptanceForm): boolean => asks === 'cash-only' && cash === 0;

const standsWhole = (form: AcceptanceForm): boolean =>
  isCorrection(form) && form.units.every(({ kept, ordered }) => kept === ordered);

export const canClear = (form: AcceptanceForm): boolean =>
  form.asks === 'cash-only' ? !isBackUnpaid(form) : !standsWhole(form);

export const clearedOf = ({ asks, units, total }: AcceptanceForm, { reason }: AcceptanceDraft): AcceptanceDraft => ({
  kept: Object.fromEntries(units.map((unit) => [returnedUnitIdOf(unit), unit.ordered])),
  cash: asks === 'cash-only' ? '0' : String(total),
  reason,
});

export const asksCash = ({ asks, isExchange }: AcceptanceForm): boolean => asks === 'cash-only' || !isExchange;

export const typedCashOf = ({ cash }: AcceptanceDraft): number | null =>
  wholeNumberOf(normalizeForSearch(cash)) ?? null;

/** Nothing at all can be recorded now. */
export const isShut = ({ blocked, onlyEverything }: AcceptanceForm): boolean => blocked !== null && !onlyEverything;

export const canQuote = (form: AcceptanceForm, draft: AcceptanceDraft): boolean =>
  form.asks === 'kept-units' && form.blocked === null && refusedCountOf(form, draft) > 0 && !keptNothing(form, draft);

export type QuoteView =
  { readonly status: 'idle' | 'waiting' | 'failed' } | { readonly status: 'ready'; readonly quote: AcceptanceQuote };

export const isSameKept = (one: readonly PickedUnits[], other: readonly PickedUnits[]): boolean =>
  one.length === other.length && one.every(({ quantity }, at) => quantity === other[at]?.quantity);

export interface QuoteAnswer {
  readonly isWanted: boolean;
  readonly asked: readonly PickedUnits[];
  readonly shown: readonly PickedUnits[];
  readonly isError: boolean;
  readonly isPlaceholderData: boolean;
  readonly data: AcceptanceQuote | undefined;
}

export function quoteViewOf({ isWanted, asked, shown, isError, isPlaceholderData, data }: QuoteAnswer): QuoteView {
  if (!isWanted) return { status: 'idle' };
  if (!isSameKept(asked, shown)) return { status: 'waiting' };
  if (data !== undefined && !isPlaceholderData) return { status: 'ready', quote: data };
  return { status: isError ? 'failed' : 'waiting' };
}

function keptWaitIdOf(form: AcceptanceForm, draft: AcceptanceDraft): string | null {
  if (form.asks === 'cash-only') return null;
  if (keptNothing(form, draft)) return 'order-ops.acceptance-wait-nothing';
  if (refusedCountOf(form, draft) > 0) return null;
  return canClear(form) ? 'order-ops.acceptance-wait-undo' : 'order-ops.acceptance-wait-refused';
}

function moneyWaitIdOf(form: AcceptanceForm, draft: AcceptanceDraft, quote: QuoteView): string | null {
  if (!asksCash(form)) return quote.status === 'ready' ? null : 'order-ops.acceptance-wait-amounts';
  const cash = typedCashOf(draft);
  if (cash === null && draft.cash.trim() !== '') return 'order-ops.acceptance-wait-cash';
  if (form.asks === 'cash-only') {
    if (cash !== null && cash > 0) return null;
    return isBackUnpaid(form) ? 'order-ops.acceptance-wait-paid' : 'order-ops.acceptance-wait-unpaid';
  }
  return cash === null ? 'order-ops.acceptance-wait-cash' : null;
}

export const reasonWaitIdOf = (form: AcceptanceForm, { reason }: AcceptanceDraft): string | null =>
  isCorrection(form) && reason.trim() === '' ? 'order-ops.acceptance-wait-reason' : null;

export const waitIdOf = (form: AcceptanceForm, draft: AcceptanceDraft, quote: QuoteView): string | null =>
  keptWaitIdOf(form, draft) ?? moneyWaitIdOf(form, draft, quote) ?? reasonWaitIdOf(form, draft);

export interface AcceptanceContradiction {
  readonly returns: readonly ContradictedReturn[];
  readonly mayReverse: boolean;
}

export function contradictionIn(error: unknown): AcceptanceContradiction | null {
  if (codeOf(error) !== ACCEPTANCE_ERROR_CODES.CONTRADICTED) return null;
  const { returns = [], mayReverse = false } =
    (error as { readonly body?: Partial<AcceptanceContradiction> }).body ?? {};
  return { returns, mayReverse };
}

export const isChangedMeanwhile = (error: unknown): boolean => codeOf(error) === ACCEPTANCE_ERROR_CODES.CHANGED;

export const isAnswerLost = (error: unknown): boolean => codeOf(error) === undefined;

export const isOtherVersion = (seen: string | null | undefined, form: AcceptanceForm | undefined): boolean =>
  seen !== undefined && form !== undefined && seen !== form.version;

const reversedOf = (contradiction: AcceptanceContradiction | null) =>
  contradiction === null ? {} : { reverseReturnIds: contradiction.returns.map(({ id }) => id) };

export function recordBodyOf(
  form: AcceptanceForm,
  draft: AcceptanceDraft,
  contradiction: AcceptanceContradiction | null,
): RecordBody {
  const cash = typedCashOf(draft);
  return {
    ...{ kept: keptUnitsOf(form, draft), seen: form.version },
    ...(asksCash(form) && cash !== null ? { cash } : {}),
    ...(isCorrection(form) ? { reason: draft.reason.trim() } : {}),
    ...reversedOf(contradiction),
  };
}

const MOVE_IDS: Readonly<Record<UndoneStockMove, string>> = {
  'off-shelf': 'order-ops.undo-off-shelf',
  'back-on-shelf': 'order-ops.undo-back-on-shelf',
  'off-damaged': 'order-ops.undo-off-damaged',
  'no-longer-missing': 'order-ops.undo-no-longer-missing',
  'no-longer-written-off': 'order-ops.undo-no-longer-written-off',
};
const STAYS_IDS = { shelf: 'order-ops.undo-shelf-stays', damaged: 'order-ops.undo-damaged-stays' } as const;

export interface UndoneLine {
  readonly messageId: string;
  readonly name: string;
  readonly count?: number;
}

export const undoneLinesOf = ({ moves, countedSince }: ContradictedReturn): UndoneLine[] => [
  ...moves.map(({ name, move, quantity }) => ({ messageId: MOVE_IDS[move], name, count: quantity })),
  ...countedSince.map(({ name, bucket }) => ({ messageId: STAYS_IDS[bucket], name })),
];

export interface KeptGroup {
  readonly itemId: string;
  readonly isPack: boolean;
  readonly packLabel: string | null;
  readonly units: readonly AcceptanceUnit[];
}

export function keptGroupsOf(units: readonly AcceptanceUnit[]): KeptGroup[] {
  const itemIds = [...new Set(units.map(({ itemId }) => itemId))];
  return itemIds.map((itemId) => {
    const own = units.filter((unit) => unit.itemId === itemId);
    return {
      ...{ itemId, units: own },
      isPack: own.some(({ componentId }) => componentId !== null),
      packLabel: own[0]?.packLabel ?? null,
    };
  });
}
