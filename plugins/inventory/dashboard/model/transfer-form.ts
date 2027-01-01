import { type StockPlaceView, type TransferStockBody, transferStockBodySchema } from '@cod/shared';
import { typedNumberOf } from './numbers';

export interface TransferForm {
  readonly fromId: string;
  readonly toId: string;
  readonly units: string;
}

export function firstTransferOf(places: readonly StockPlaceView[]): TransferForm {
  const [fullest] = [...places].sort((one, other) => other.quantity - one.quantity);
  const other = places.find(({ locationId }) => locationId !== fullest?.locationId);
  return { fromId: fullest?.locationId ?? '', toId: other?.locationId ?? '', units: '' };
}

export function transferBodyOf(variantId: string, { fromId, toId, units }: TransferForm): TransferStockBody | null {
  const parsed = transferStockBodySchema.safeParse({
    variantId,
    fromLocationId: fromId,
    toLocationId: toId,
    quantity: typedNumberOf(units),
  });
  return parsed.success ? parsed.data : null;
}
