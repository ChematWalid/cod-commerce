import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { OrderDetailDto } from '../../order-detail/dto';
import type { OrderFormViewProps } from '../components/order-form-view';
import { formLocksOf, mayEditDetailsOf, mayTypeShippingOf } from '../model/edit-access';
import { fieldErrorsOf, formOfOrder } from '../model/form';
import { pricingOfStored, submitBlockOf } from '../model/pricing';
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
  const { lines: linesLocked, ...locks } = formLocksOf(order);
  const rights = {
    mayTypeShipping: mayTypeShippingOf(order),
    mayEditDetails: mayEditDetailsOf(order),
    mayEditItems: !linesLocked,
  };
  const changed = differs(initial, binding.form);
  const { pricing, refresh } = useOrderPricing({
    kind: 'edit',
    scope,
    orderId: order.id,
    storedTotal: order.totals.total,
    rights,
    form: binding.form,
    changed,
  });
  // Nothing to price until the agent changes something: the order's own money stands.
  const shown = changed ? pricing : pricingOfStored(order.totals);
  const target = { kind: 'edit', orderId: order.id, rights } as const;
  const submit = useOrderSubmit({ scope, target, form: binding.form, pricing, refreshPricing: refresh });
  const errors = fieldErrorsOf(binding.form);
  return {
    binding,
    scope,
    pricing: shown,
    submit,
    blockId: submitBlockOf({ hasStore: ready, errors, pricing: shown, changed }),
    locks,
    linesLocked,
    mayTypeShipping: rights.mayTypeShipping,
    submitLabelId: 'order-ops.form-edit-submit',
    top: null,
  };
}
