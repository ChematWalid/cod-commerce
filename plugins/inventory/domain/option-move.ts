import type { MoveToOptionBody, OptionPrices, StockReason } from '@cod/shared';
import type { Movement } from './movement-types';

const MOVED_TO_OPTION = 'moved_to_option' satisfies StockReason;

export const isMovedToOption = ({ reason }: Pick<Movement, 'reason'>): boolean => reason === MOVED_TO_OPTION;

type MovedUnits = Pick<Movement, 'reason' | 'bucket' | 'quantity'>;

export const unitsMoved = ({ quantity, damaged }: MoveToOptionBody): readonly MovedUnits[] =>
  [
    { reason: MOVED_TO_OPTION, bucket: 'shelf', quantity } as const,
    { reason: MOVED_TO_OPTION, bucket: 'damaged', quantity: damaged } as const,
  ].filter((moved) => moved.quantity > 0);

export type OptionUnits = Readonly<Record<'onHand' | 'damaged' | 'held' | 'withCarrier' | 'missing', number>>;

const hasNone = (units: OptionUnits): boolean => Object.values(units).every((count) => count === 0);

export const keepsTheValue = ({ from, to }: OptionPrices, units: OptionUnits): boolean =>
  from === to || (from !== null && hasNone(units));
