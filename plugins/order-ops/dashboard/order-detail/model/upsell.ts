import { formatDzdAmount, quoteLineOf } from '@cod/shared';
import { codeOf } from '../../model/api-error';
import type { OfferOptionDto, OrderDetailDto } from '../dto';

/** The refusal code of an edit whose re-price differs from the total the agent saw (D4301). */
const TOTAL_CHANGED_CODE = 'order-ops.order-total-changed';
const KIND_CART = 'cart';
const EDIT_ITEMS_ACTION = 'edit_items';

/** Why there is no upsell, as the catalogue id of one sentence; an unknown reason gets the general sentence. */
const UNAVAILABLE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  'multi-line': 'order-ops.upsell-unavailable-multi-line',
  'not-editable': 'order-ops.upsell-unavailable-not-editable',
};
const UNAVAILABLE_OTHER_ID = 'order-ops.upsell-unavailable-other';

/** The sentence for an `unavailable` reason. */
export const unavailableMessageIdOf = (reason: string): string =>
  Object.hasOwn(UNAVAILABLE_MESSAGE_IDS, reason)
    ? (UNAVAILABLE_MESSAGE_IDS[reason] ?? UNAVAILABLE_OTHER_ID)
    : UNAVAILABLE_OTHER_ID;

/** A switch being asked about: `confirm` shows the option's priced total, `changed` the fresh one after a 409. */
export interface SwitchStep {
  readonly phase: 'confirm' | 'changed';
  readonly quantity: number;
  /** What the Switch sends as `expectedTotal`: the total the agent is looking at. */
  readonly total: number;
  /** `total` minus the order's stored total, as the server priced it. */
  readonly delta: number;
}

/** The first step of a Switch: the option's own priced total, shown before anything is written. */
export const confirmStepOf = (option: OfferOptionDto): SwitchStep => ({
  phase: 'confirm',
  quantity: option.quantity,
  total: option.total,
  delta: option.delta,
});

const numberAtPath = (value: unknown, path: readonly string[]): number | null => {
  let current = value;
  for (const key of path) {
    if (typeof current !== 'object' || current === null) return null;
    current = (current as Record<string, unknown>)[key];
  }
  return typeof current === 'number' ? current : null;
};

/** The fresh total of an `order-total-changed` refusal, the `expectedTotal` to re-send, and its delta; null otherwise. */
export function freshTotalOf(error: unknown): { readonly total: number; readonly delta: number } | null {
  if (codeOf(error) !== TOTAL_CHANGED_CODE) return null;
  const total = numberAtPath(error, ['extensions', 'preview', 'after', 'total']);
  const delta = numberAtPath(error, ['extensions', 'preview', 'delta']);
  return total === null || delta === null ? null : { total, delta };
}

/**
 * The step to show after a refused Switch: the fresh preview the server sent with `order-total-changed`, to be
 * confirmed again; null for any other failure (the caller shows that refusal's sentence).
 */
export function changedStepOf(step: SwitchStep, error: unknown): SwitchStep | null {
  const fresh = freshTotalOf(error);
  return fresh === null ? null : { phase: 'changed', quantity: step.quantity, ...fresh };
}

/** The cart line an upsell changes: the order's one plain line (the server refuses any other shape). */
const cartLineOf = (order: OrderDetailDto) => order.items.find((item) => item.kind === KIND_CART);

/** Whether this caller may switch this order: the server lists `edit_items` and the order has its one plain line. */
export const canSwitchOf = (order: OrderDetailDto): boolean =>
  order.allowedActions.includes(EDIT_ITEMS_ACTION) && cartLineOf(order) !== undefined;

/**
 * The `editCodOrder` input of a Switch: the option's quantity on the order's line and the seen total. No `client`:
 * the server keeps the stored buyer, so a Switch never rewrites the contact (ADR 0017).
 */
export function switchInputOf(order: OrderDetailDto, step: SwitchStep): object | null {
  const line = cartLineOf(order);
  if (line === undefined) return null;
  return { lines: [quoteLineOf({ ...line, quantity: step.quantity })], expectedTotal: step.total };
}

/** A price change as an agent reads it: "+3 120 DZD" more, "−500 DZD" less, nothing when equal. */
export function signedAmountOf(delta: number, language: string): string {
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : '';
  return `${sign}${formatDzdAmount(Math.abs(delta), language)}`;
}
