import { isolateName, type OrderDetailFoundParcel } from '@cod/shared';
import type { ReactNode } from 'react';
import { FOUND_PARCEL_CARD_TEST_ID } from '../constants';
import { LinkedOrder } from './linked-order';

const numberOf = (orderNumber: string | null) => ({ number: isolateName(orderNumber ?? '') });

export function FoundParcelCard({ foundParcel }: { readonly foundParcel: OrderDetailFoundParcel }): ReactNode {
  const { firstOrder, madeOrders } = foundParcel;
  return (
    <div data-testid={FOUND_PARCEL_CARD_TEST_ID} className="grid justify-items-start gap-3">
      {firstOrder && (
        <LinkedOrder
          orderId={firstOrder.id}
          textId="order-ops.found-parcel-made-for"
          linkId="order-ops.found-parcel-open"
          values={numberOf(firstOrder.orderNumber)}
        />
      )}
      {madeOrders.map(({ id, orderNumber }) => (
        <LinkedOrder
          key={id}
          orderId={id}
          textId="order-ops.found-parcel-own-order"
          linkId="order-ops.found-parcel-open"
          values={numberOf(orderNumber)}
        />
      ))}
    </div>
  );
}
