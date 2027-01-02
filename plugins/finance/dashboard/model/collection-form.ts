import {
  BUSINESS_TIME_ZONE,
  COLLECTION_DIFFERENCE_CATEGORIES,
  COLLECTION_DIFFERENCES,
  type CarrierHeldOrderView,
  type CollectionDifferenceCategory,
  type CollectionPreviewView,
  dayStartIn,
  NAMES_ITS_ORDERS,
  HOME_CURRENCY,
  signOf,
} from '@cod/shared';
import { typedAmountOf } from './amount';
import { NO_WALLET } from './entry';

export type TypedReason = Exclude<CollectionDifferenceCategory, typeof NAMES_ITS_ORDERS>;

export interface CollectionForm {
  readonly walletId: string;
  readonly amount: string;
  readonly charges: string;
  readonly note: string;
  readonly receivedOn: string;
  readonly reasons: Partial<Readonly<Record<TypedReason, string>>>;
  readonly isLeftOut: Readonly<Record<string, boolean>>;
  readonly isUnpaid: Readonly<Record<string, boolean>>;
}

export const emptyCollectionOn = (receivedOn: string): CollectionForm => ({
  ...{ walletId: '', amount: '', charges: '', note: '', receivedOn },
  ...{ reasons: {}, isLeftOut: {}, isUnpaid: {} },
});

type HeldOrder = Pick<CarrierHeldOrderView, 'id' | 'suggestLeaveOut'>;
type Choices = Readonly<Record<string, boolean>>;

export const isOrderLeftOut = ({ id, suggestLeaveOut }: HeldOrder, chosen: Choices): boolean =>
  chosen[id] ?? suggestLeaveOut;

export function leftOutIdsOf(orders: readonly HeldOrder[], chosen: Choices): readonly string[] {
  const shown = new Set(orders.map(({ id }) => id));
  const others = Object.keys(chosen).filter((id) => chosen[id] === true && !shown.has(id));
  return [...orders.filter((order) => isOrderLeftOut(order, chosen)).map(({ id }) => id), ...others].sort();
}

export interface CollectionFacts {
  readonly carrierAccountId: string;
  readonly heldKey: string;
  readonly openCharges: string;
  readonly orders: readonly HeldOrder[];
}

export type Direction = 'plus' | 'minus';

const signIn = (category: TypedReason, direction: Direction): 1 | -1 => {
  const { sign } = COLLECTION_DIFFERENCES[category];
  return (sign === 'either' ? direction : sign) === 'plus' ? 1 : -1;
};

const isTyped = (category: CollectionDifferenceCategory): category is TypedReason => category !== NAMES_ITS_ORDERS;

export const reasonsFor = (direction: Direction): readonly TypedReason[] =>
  COLLECTION_DIFFERENCE_CATEGORIES.filter(isTyped).filter((category) =>
    ['either', direction].includes(COLLECTION_DIFFERENCES[category].sign),
  );

const typedOf = (text: string | undefined): number | null | undefined => typedAmountOf(text ?? '', HOME_CURRENCY);

export interface OpeningDraft {
  readonly deliveryAgentId: string;
  readonly heldKey: string;
  readonly deliveredBefore: string;
  readonly leaveOutOrderIds: readonly string[];
}

export interface CollectionDraft {
  readonly deliveryAgentId: string;
  readonly heldKey: string;
  readonly walletId?: null;
  readonly amount?: number;
  readonly charges?: number;
  readonly leaveOutOrderIds: readonly string[];
  readonly differences: readonly { readonly category: TypedReason; readonly amount: number }[];
  readonly unpaidOrderIds: readonly string[];
}

export type PreviewDraft = CollectionDraft | OpeningDraft;

export type CollectionProblems = Partial<Record<'amount' | 'charges' | TypedReason, string>>;

const reasonLinesOf = (reasons: CollectionForm['reasons'], direction: Direction | null) =>
  (direction === null ? [] : reasonsFor(direction)).flatMap((category) => {
    const amount = typedOf(reasons[category]);
    return typeof amount === 'number' && amount > 0
      ? [{ category, amount: amount * signIn(category, direction ?? 'plus') }]
      : [];
  });

export function draftOf(form: CollectionForm, facts: CollectionFacts, direction: Direction | null): CollectionDraft {
  const [amount, charges] = [typedOf(form.amount), typedOf(form.charges)];
  const leaveOutOrderIds = leftOutIdsOf(facts.orders, form.isLeftOut);
  const isLeftOut = new Set(leaveOutOrderIds);
  const side = signOf(facts.openCharges) === 'minus' ? -1 : 1;
  const unpaid = direction === 'minus' ? Object.keys(form.isUnpaid) : [];
  return {
    ...{ deliveryAgentId: facts.carrierAccountId, heldKey: facts.heldKey, leaveOutOrderIds },
    ...(form.walletId === NO_WALLET ? { walletId: null } : {}),
    ...(typeof amount === 'number' ? { amount } : {}),
    ...(typeof charges === 'number' ? { charges: charges === 0 ? 0 : charges * side } : {}),
    differences: reasonLinesOf(form.reasons, direction),
    unpaidOrderIds: unpaid.filter((id) => form.isUnpaid[id] === true && !isLeftOut.has(id)).sort(),
  };
}

export function problemsOf({ amount, charges, reasons }: CollectionForm): CollectionProblems {
  const typed = Object.entries({ amount, charges, ...reasons });
  return Object.fromEntries(
    typed.flatMap(([field, text]) => (typedOf(text) === undefined ? [[field, 'finance.amount-invalid']] : [])),
  );
}

export function directionOf(preview: Pick<CollectionPreviewView, 'difference'> | undefined): Direction | null {
  const sign = signOf(preview?.difference ?? 0);
  return sign === 'none' ? null : sign;
}

export const mayRecord = (
  { needsNote, isAllowed }: Pick<CollectionPreviewView, 'needsNote' | 'isAllowed'>,
  note: string,
): boolean => isAllowed && (!needsNote || note.trim() !== '');

export const receivedAtOf = (day: string): string => dayStartIn(day, BUSINESS_TIME_ZONE).toISOString();

export function collectionBodyOf(
  { unpaidOrderIds, differences, ...draft }: CollectionDraft,
  { unpaidAmount }: Pick<CollectionPreviewView, 'unpaidAmount'>,
  { walletId, note, receivedOn }: Pick<CollectionForm, 'note' | 'receivedOn'> & { readonly walletId: string | null },
  today: string,
) {
  const missing = { category: NAMES_ITS_ORDERS, amount: -unpaidAmount, orderIds: unpaidOrderIds };
  const written = note.trim();
  return {
    ...{ ...draft, walletId },
    differences: [...differences, ...(unpaidOrderIds.length === 0 ? [] : [missing])],
    ...(receivedOn === today ? {} : { occurredAt: receivedAtOf(receivedOn) }),
    ...(written === '' ? {} : { note: written }),
  };
}
