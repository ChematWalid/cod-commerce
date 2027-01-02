import {
  type CountedSinceView,
  type DoubtAnswer,
  FINANCE_KEYS_OF,
  isolateName,
  type ParcelDoubtView,
  type SettledDoubtView,
  type SettleDoubtRequest,
  toSnowflake,
  type WasBackAtCount,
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
  const { state, neverSentAt, leadsTo, blockedBy } = doubt;
  if (state === 'inDoubt') return 'carriers.doubt-unknown';
  if (blockedBy !== null) return BLOCKED_IDS[blockedBy];
  if (leadsTo === null) return 'carriers.doubt-found-not-followed';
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
  handledByHand: {
    label: 'carriers.doubt-by-hand',
    title: 'carriers.doubt-by-hand-title',
    hint: 'carriers.doubt-by-hand-hint',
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
  if (answer !== 'carrierHasIt' || leadsTo !== 'ownOrder') return texts;
  return state === 'notAdopted' ? MAKE_ORDER_TEXTS : { ...texts, hint: OWN_ORDER_HINT };
}

export const missingNumbersOf = (doubt: ParcelDoubtView, form: NumbersForm): readonly (keyof NumbersForm)[] => [
  ...(doubt.needsTrackingNumber && form.trackingNumber.trim() === '' ? (['trackingNumber'] as const) : []),
  ...(doubt.needsCarrierParcelId && form.carrierParcelId.trim() === '' ? (['carrierParcelId'] as const) : []),
];

export type AnswerOfDoubt = Exclude<DoubtAnswer, 'handledByHand'>;

export function answerBodyOf(doubt: ParcelDoubtView, answer: AnswerOfDoubt, form: NumbersForm): SettleDoubtRequest {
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

export type GoodsAnswer = 'back' | 'gone';
export type AtCountAnswer = 'wasBack' | 'backLater';

export interface ByHandForm {
  readonly goods: GoodsAnswer | undefined;
  readonly note: string;
  readonly atCount: Readonly<Record<string, AtCountAnswer>>;
}

export const NOTHING_SAID: ByHandForm = { goods: undefined, note: '', atCount: {} };

export const GOODS_LABEL_IDS: Readonly<Record<GoodsAnswer, string>> = {
  back: 'carriers.by-hand-back',
  gone: 'carriers.by-hand-gone',
};

export const AT_COUNT_LABEL_IDS: Readonly<Record<AtCountAnswer, string>> = {
  wasBack: 'carriers.by-hand-was-back',
  backLater: 'carriers.by-hand-back-later',
};

export const countKeyOf = ({ variantId, countedAt }: CountedSinceView): string => `${variantId} ${countedAt}`;

export const GOODS_HINT_IDS: Readonly<Record<GoodsAnswer, string>> = {
  back: 'carriers.by-hand-back-hint',
  gone: 'carriers.by-hand-gone-hint',
};

export const moneyMessageIdOf = (held: ReadonlySet<string>): string =>
  held.has(FINANCE_KEYS_OF.recordEntries) ? 'carriers.by-hand-money-add' : 'carriers.by-hand-money-tell';

function atCountOf(countedSince: readonly CountedSinceView[], { atCount }: ByHandForm): WasBackAtCount[] | null {
  const said = countedSince.flatMap((counted) => {
    const { variantId, countedAt } = counted;
    const answer = atCount[countKeyOf(counted)];
    return answer === undefined ? [] : [{ variantId, countedAt, wasBack: answer === 'wasBack' }];
  });
  return said.length === countedSince.length ? said : null;
}

export function byHandBodyOf({ parcelId, countedSince }: ParcelDoubtView, form: ByHandForm): SettleDoubtRequest | null {
  if (form.goods === undefined) return null;
  const note = form.note.trim();
  const said = { parcelId: toSnowflake(parcelId), answer: 'handledByHand', ...(note === '' ? {} : { note }) } as const;
  if (form.goods === 'gone') return { ...said, areGoodsBack: false };
  const wereBackAtCount = atCountOf(countedSince, form);
  if (wereBackAtCount === null) return null;
  return { ...said, areGoodsBack: true, ...(wereBackAtCount.length === 0 ? {} : { wereBackAtCount }) };
}

const isUnfollowed = ({ state, leadsTo }: ParcelDoubtView): boolean => state === 'notAdopted' && leadsTo === null;

export const unansweredOf = (doubts: readonly ParcelDoubtView[]): readonly ParcelDoubtView[] =>
  doubts.filter((doubt) => doubt.neverSentAt === null && !isUnfollowed(doubt));

export const unfollowedOf = (doubts: readonly ParcelDoubtView[]): readonly ParcelDoubtView[] =>
  doubts.filter(isUnfollowed);

export const mayAllBeNeverSent = (doubts: readonly ParcelDoubtView[]): boolean =>
  doubts.every(({ answers }) => answers.includes('neverSent'));

const DONE_IDS: Readonly<Record<SettledDoubtView['outcome'], string>> = {
  neverSent: 'carriers.doubt-toast-never-sent',
  shipped: 'carriers.doubt-toast-shipped',
  ownOrder: 'carriers.doubt-toast-own-order',
  ownOrderFailed: 'carriers.doubt-toast-own-order-failed',
  recorded: 'carriers.doubt-toast-recorded',
  handledByHand: 'carriers.doubt-toast-by-hand',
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
