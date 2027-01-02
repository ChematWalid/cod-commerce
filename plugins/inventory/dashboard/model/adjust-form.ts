import {
  type AdjustStockBody,
  adjustStockBodySchema,
  isCountReason,
  type MANUAL_STOCK_REASONS,
  type StockCountQuestion,
} from '@cod/shared';
import { type Direction, DIRECTIONS } from './movements-search';
import { typedNumberOf } from './numbers';

export type ManualReason = (typeof MANUAL_STOCK_REASONS)[number];

export interface AdjustForm {
  readonly reason: ManualReason;
  readonly direction: Direction;
  readonly units: string;
  readonly note: string;
  readonly isFromWallet: boolean;
  readonly answers: Readonly<Record<string, boolean>>;
}

export const FIRST_ADJUST_FORM: AdjustForm = {
  reason: 'received',
  direction: 'in',
  units: '',
  note: '',
  isFromWallet: true,
  answers: {},
};

const ONE_UNIT = '1';

const answersOf = ({ reason, answers }: AdjustForm): AdjustStockBody['shipments'] => {
  const told = Object.entries(answers).map(([shipmentId, isCounted]) => ({ shipmentId, isCounted }));
  return isCountReason(reason) && told.length > 0 ? told : undefined;
};

const candidateOf = (form: AdjustForm): unknown => {
  const { reason, direction, units, note, isFromWallet } = form;
  const typed = typedNumberOf(units);
  const delta = direction === 'out' && typeof typed === 'number' && typed > 0 ? -typed : typed;
  const isAlreadyPaid = reason === 'received' && !isFromWallet;
  return { reason, delta, note: note.trim() === '' ? undefined : note, isAlreadyPaid, shipments: answersOf(form) };
};

export function adjustBodyOf(form: AdjustForm): AdjustStockBody | null {
  const parsed = adjustStockBodySchema.safeParse(candidateOf(form));
  return parsed.success ? parsed.data : null;
}

const accepts = (form: AdjustForm, change: Partial<AdjustForm>): boolean =>
  adjustBodyOf({ ...form, ...change }) !== null;

export const directionsOf = (reason: ManualReason): readonly Direction[] =>
  DIRECTIONS.filter((direction) => accepts(FIRST_ADJUST_FORM, { reason, direction, units: ONE_UNIT }));

export const isAnswered = ({ answers }: AdjustForm, questions: readonly StockCountQuestion[]): boolean =>
  questions.every(({ shipmentId }) => answers[shipmentId] !== undefined);

export const answering = (form: AdjustForm, shipmentId: string, isCounted: boolean): AdjustForm => ({
  ...form,
  answers: { ...form.answers, [shipmentId]: isCounted },
});

export const recounting = (form: AdjustForm): AdjustForm => ({ ...form, units: '', answers: {} });

export const mayBeZero = (reason: ManualReason): boolean => accepts(FIRST_ADJUST_FORM, { reason, units: '0' });

const USUALLY_REMOVES: Readonly<Record<ManualReason, boolean>> = {
  ...{ received: false, correction: false, stock_count: false },
  ...{ damaged: true, theft_or_loss: true, promotion_or_gift: true },
};

export function withReason(form: AdjustForm, reason: ManualReason): AdjustForm {
  const directions = directionsOf(reason);
  const wanted = USUALLY_REMOVES[reason] ? 'out' : form.direction;
  const direction = directions.includes(wanted) ? wanted : (directions[0] ?? wanted);
  return { ...form, reason, direction };
}

export const asksWhoPays = ({ reason }: AdjustForm, price: number | null | undefined): boolean =>
  reason === 'received' && typeof price === 'number' && price > 0;

export const shelfAfter = (onHand: number | undefined, form: AdjustForm): number | null => {
  const body = adjustBodyOf(form);
  if (body === null || onHand === undefined) return null;
  return onHand + body.delta >= 0 ? onHand + body.delta : null;
};
