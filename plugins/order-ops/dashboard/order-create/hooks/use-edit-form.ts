import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderDetailDto } from '../../order-detail/dto';
import type { OrderFormViewProps } from '../components/order-form-view';
import { itemsLockedOf, mayTypeShippingOf } from '../model/edit-access';
import { fieldErrorsOf, formOfOrder } from '../model/form';
import { submitBlockOf } from '../model/pricing';
import { differs } from '../model/requests';
import { useOrderForm } from './use-order-form';
import { useOrderPricing } from './use-order-pricing';
import { useOrderSubmit } from './use-order-submit';

/**
 * The edit form of an order: its values, the server's preview of the change, and the save. What it locks and whether
 * a delivery price may be typed come from the order's own `editReach` and `allowedActions`.
 */
export function useEditForm(order: OrderDetailDto, scope: StoreScope | null, ready: boolean): OrderFormViewProps {
  const initial = formOfOrder(order);
  const binding = useOrderForm(initial);
  const itemsLocked = itemsLockedOf(order);
  const mayTypeShipping = mayTypeShippingOf(order);
  const changed = differs(initial, binding.form);
  const { pricing, refresh } = useOrderPricing({
    kind: 'edit',
    scope,
    orderId: order.id,
    storedTotal: order.totals.total,
    mayTypeShipping,
    form: binding.form,
    changed,
  });
  const target = { kind: 'edit', orderId: order.id, mayTypeShipping } as const;
  const submit = useOrderSubmit({ scope, target, form: binding.form, pricing, refreshPricing: refresh });
  const errors = fieldErrorsOf(binding.form);
  return {
    binding,
    scope,
    pricing,
    submit,
    blockId: submitBlockOf({ hasStore: ready, errors, pricing, changed }),
    locks: { contact: false, destination: itemsLocked },
    linesLocked: itemsLocked,
    mayTypeShipping,
    submitLabelId: 'order-ops.form-edit-submit',
    top: null,
  };
}
