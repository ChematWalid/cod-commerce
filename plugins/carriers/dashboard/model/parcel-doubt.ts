import {
  type DoubtAnswer,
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

export const doubtMessageIdOf = ({ state, answers, neverSentAt }: ParcelDoubtView): string => {
  if (state === 'inDoubt') return 'carriers.doubt-unknown';
  if (answers.length === 0) return 'carriers.doubt-found-not-followed';
  return neverSentAt === null ? 'carriers.doubt-found' : 'carriers.doubt-found-after-never';
};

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
  recorded: 'carriers.doubt-toast-recorded',
};

export function settledMessageOf({ outcome, shortItems }: SettledDoubtView): {
  readonly id: string;
  readonly values?: Readonly<Record<string, string>>;
} {
  if (shortItems.length === 0) return { id: DONE_IDS[outcome] };
  return { id: 'carriers.doubt-toast-shipped-short', values: { items: shortItems.join(', ') } };
}
