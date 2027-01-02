import {
  type LocationView,
  type MoveToOptionBody,
  moveToOptionBodySchema,
  type StockVariantView,
  type Words,
} from '@cod/shared';
import { atLocation } from './locations';
import { typedNumberOf } from './numbers';

export interface MoveForm {
  readonly toVariantId: string;
  readonly units: string;
  readonly damaged: string;
}

export const FIRST_MOVE_FORM: MoveForm = { toVariantId: '', units: '', damaged: '' };

export const optionsToFill = (
  options: readonly StockVariantView[],
  { variantId }: Pick<StockVariantView, 'variantId'>,
): readonly StockVariantView[] => options.filter((option) => option.variantId !== variantId && !option.isRemoved);

export const heldWordsOf = ({ allocated = 0 }: Pick<StockVariantView, 'allocated'>): Words | null =>
  allocated > 0 ? { id: 'inventory.move-held', values: { count: allocated } } : null;

const unitsIn = (text: string): number | null | undefined => (text.trim() === '' ? 0 : typedNumberOf(text));

export function moveBodyOf(form: MoveForm, location: LocationView | undefined): MoveToOptionBody | null {
  const { toVariantId, units, damaged } = form;
  const move = { toVariantId, quantity: unitsIn(units), damaged: unitsIn(damaged) };
  const parsed = moveToOptionBodySchema.safeParse(atLocation(move, location));
  return parsed.success ? parsed.data : null;
}
