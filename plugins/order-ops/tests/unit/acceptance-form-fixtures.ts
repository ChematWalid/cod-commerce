import type { AcceptanceForm } from '@cod/shared';
import {
  draftOf,
  NOTHING_TYPED,
  type QuoteView,
  type TypedAcceptance,
  typedOver,
  waitIdOf,
} from '../../dashboard/order-detail/model/acceptance';

export const SHIRT = { itemId: '10', componentId: null, label: 'Shirt', packLabel: null, ordered: 3, kept: 3 };
export const PACK = { itemId: '20', packLabel: 'Duo', ordered: 1, kept: 1 };
export const CAP = { ...PACK, componentId: '21', label: 'Cap' };
export const BELT = { ...PACK, componentId: '22', label: 'Belt' };
export const FORM: AcceptanceForm = {
  ...{ blocked: null, onlyEverything: false, asks: 'kept-units', acceptanceId: null, version: null, isExchange: false },
  ...{ cash: null, total: 3_500, shipping: 500, units: [SHIRT, CAP, BELT] },
};
export const CORRECTION: AcceptanceForm = {
  ...{ ...FORM, acceptanceId: '77', version: '77', cash: 2_500 },
  units: [{ ...SHIRT, kept: 2 }, CAP, BELT],
};
export const WHOLE: AcceptanceForm = { ...FORM, acceptanceId: '79', version: '79', cash: 3_500 };
export const RETURNED: AcceptanceForm = { ...FORM, asks: 'cash-only', units: [] };
export const IDLE: QuoteView = { status: 'idle' };
export const QUOTE = { expected: 2_500, collect: 2_500, owed: 0 };
export const READY: QuoteView = { status: 'ready', quote: QUOTE };

export const typed = (form: AcceptanceForm, update: Partial<TypedAcceptance>) => {
  const { cash, ...rest } = update;
  return typedOver(form, NOTHING_TYPED, { ...rest, ...(typeof cash === 'string' ? { cash } : {}) });
};
export const drafted = (form: AcceptanceForm, update: Partial<TypedAcceptance>) => draftOf(form, typed(form, update));
export const waits = (form: AcceptanceForm, update: Partial<TypedAcceptance>, quote: QuoteView = IDLE) =>
  waitIdOf(form, drafted(form, update), quote)?.replace('order-ops.acceptance-wait-', '') ?? null;
export const shirts = (quantity: number) => ({ '10': quantity });
