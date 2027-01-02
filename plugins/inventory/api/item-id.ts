import { idSchema } from '@cod/shared';
import { StockItemNotFoundError } from '../domain/errors';

export function itemIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new StockItemNotFoundError();
  return id;
}
