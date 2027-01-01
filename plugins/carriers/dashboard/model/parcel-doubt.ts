import {
  type DoubtAnswer,
  isolateName,
  type ParcelDoubtView,
  type SettledDoubtView,
  type SettleDoubtRequest,
  toSnowflake,
} from '@cod/shared';

export interface NumbersForm {
  readonly trackingNumber: string;
  readonly carrierParcelId: string;
}

export const NO_NUMBERS: NumbersForm = { trackingNumber: '', carrierParcelId: '' };

const BLOCKED_IDS: Readonly<Record<NonNullable<ParcelDoubtView['blockedBy']>, string>> = {
  productDeleted: 'carriers.doubt-found-product-deleted',
  siblingLeaving: 'carriers.doubt-found-sibling-leaving',
};

export const doubtMessageIdOf = (doubt: ParcelDoubtView): string => {
  const { state, answers, neverSentAt, leadsTo, blockedBy } = doubt;
  if (state === 'inDoubt') return 'carriers.doubt-unknown';
  if (blockedBy !== null) return BLOCKED_IDS[blockedBy];
  if (answers.length === 0) return 'carriers.doubt-found-not-followed';
  if (leadsTo === 'ownOrder') return 'carriers.doubt-found-own-order';
  return neverSentAt === null ? 'carriers.doubt-found' : 'carriers.doubt-found-after-never';
};

interface AnswerTexts {
  readonly label: string;
  readonly title: string;
  readonly hint: string;
}

const ANSWER_TEXTS: Readonly<Record<DoubtAnswer, AnswerTexts>> = {
  neverSent: {
    label: 'carriers.doubt-never-sent',
    title: 'carriers.doubt-never-sent-title',
    hint: 'carriers.doubt-never-sent-hint',
  },
  carrierHasIt: {
    label: 'carriers.doubt-has-it',
    title: 'carriers.doubt-has-it-title',
    hint: 'carriers.doubt-has-it-hint',
  },
};

const OWN_ORDER_HINT = 'carriers.doubt-own-order-hint';
const MAKE_ORDER_TEXTS: AnswerTexts = {
  label: 'carriers.doubt-make-order',
  title: 'carriers.doubt-make-order-title',
  hint: OWN_ORDER_HINT,
};

export function answerTextsOf({ state, leadsTo }: ParcelDoubtView, answer: DoubtAnswer): AnswerTexts {
  const texts = ANSWER_TEXTS[answer];
  if (answer === 'neverSent' || leadsTo !== 'ownOrder') return texts;
  return state === 'notAdopted' ? MAKE_ORDER_TEXTS : { ...texts, hint: OWN_ORDER_HINT };
}

export const missingNumbersOf = (doubt: ParcelDoubtView, form: NumbersForm): readonly (keyof NumbersForm)[] => [
  ...(doubt.needsTrackingNumber && form.trackingNumber.trim() === '' ? (['trackingNumber'] as const) : []),
  ...(doubt.needsCarrierParcelId && form.carrierParcelId.trim() === '' ? (['carrierParcelId'] as const) : []),
];

export function answerBodyOf(doubt: ParcelDoubtView, answer: DoubtAnswer, form: NumbersForm): SettleDoubtRequest {
  const { needsTrackingNumber, needsCarrierParcelId } = doubt;
  const parcelId = toSnowflake(doubt.parcelId);
  if (answer === 'neverSent') return { parcelId, answer };
  return {
    parcelId,
    answer,
    ...(needsTrackingNumber ? { trackingNumber: form.trackingNumber.trim() } : {}),
    ...(needsCarrierParcelId ? { carrierParcelId: form.carrierParcelId.trim() } : {}),
  };
}

export const unansweredOf = (doubts: readonly ParcelDoubtView[]): readonly ParcelDoubtView[] =>
  doubts.filter(({ neverSentAt, answers }) => neverSentAt === null && answers.length > 0);

export const unfollowedOf = (doubts: readonly ParcelDoubtView[]): readonly ParcelDoubtView[] =>
  doubts.filter(({ state, answers }) => state === 'notAdopted' && answers.length === 0);

export const mayAllBeNeverSent = (doubts: readonly ParcelDoubtView[]): boolean =>
  doubts.every(({ answers }) => answers.includes('neverSent'));

const DONE_IDS: Readonly<Record<SettledDoubtView['outcome'], string>> = {
  neverSent: 'carriers.doubt-toast-never-sent',
  shipped: 'carriers.doubt-toast-shipped',
  ownOrder: 'carriers.doubt-toast-own-order',
  ownOrderFailed: 'carriers.doubt-toast-own-order-failed',
  recorded: 'carriers.doubt-toast-recorded',
};

const SHORT_IDS = {
  shipped: 'carriers.doubt-toast-shipped-short',
  ownOrder: 'carriers.doubt-toast-own-order-short',
} as const;

export function settledMessageOf({ outcome, shortItems, ownOrder }: SettledDoubtView): {
  readonly id: string;
  readonly values?: Readonly<Record<string, string>>;
} {
  const number: Readonly<Record<string, string>> =
    ownOrder === null ? {} : { number: isolateName(ownOrder.orderNumber) };
  const items = shortItems.join(', ');
  if (items !== '') return { id: SHORT_IDS[ownOrder === null ? 'shipped' : 'ownOrder'], values: { ...number, items } };
  return ownOrder === null ? { id: DONE_IDS[outcome] } : { id: DONE_IDS[outcome], values: number };
}
