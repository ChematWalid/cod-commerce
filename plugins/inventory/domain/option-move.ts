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

interface OptionGoods {
  readonly onHand: number;
  readonly damaged: number;
}

export const keepsTheValue = ({ from, to }: OptionPrices, { onHand, damaged }: OptionGoods): boolean =>
  from === to || (onHand === 0 && damaged === 0);
