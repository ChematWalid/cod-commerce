import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useOrderWrite } from '../../order-detail/hooks/use-order-write';
import type { OrderForm } from '../model/form';
import type { PricingView } from '../model/pricing';
import { refusalOutcomeOf } from '../model/refusal';
import { duplicateBodyOf, editBodyOf, placementOf } from '../model/requests';
import { createOrder, duplicateOrder, editOrder } from '../queries';

/** What the submit does: a new order, a copy of an order, or a change to an order. */
export type SubmitTarget =
  | { readonly kind: 'create'; readonly storeId: string }
  | { readonly kind: 'duplicate'; readonly sourceId: string }
  | { readonly kind: 'edit'; readonly orderId: string; readonly mayTypeShipping: boolean };

interface SubmitArgs {
  readonly scope: StoreScope | null;
  readonly target: SubmitTarget;
  readonly form: OrderForm;
  readonly pricing: PricingView;
  readonly refreshPricing: () => void;
}

export interface OrderSubmit {
  readonly submit: () => void;
  readonly pending: boolean;
  /** The catalogue id of the server's last refusal, shown above the button. */
  readonly refusalId: string | null;
  /** The total the agent saw when the server said it had changed; null when it has not. */
  readonly changedFrom: number | null;
}

/** Runs the write of the form's target and returns the id of the order the page then opens. */
async function runWrite({ scope, target, form, pricing }: SubmitArgs, key: string): Promise<string> {
  const expectedTotal = pricing.total ?? 0;
  if (target.kind === 'create') {
    const input = { ...placementOf(target.storeId, form), expectedTotal };
    return (await createOrder(scope, input, key)).id;
  }
  if (target.kind === 'duplicate') {
    return (await duplicateOrder(scope, target.sourceId, duplicateBodyOf(form), key)).id;
  }
  await editOrder(scope, target.orderId, editBodyOf(form, expectedTotal, target.mayTypeShipping));
  return target.orderId;
}

/**
 * Submits the form with the total the agent saw. One idempotency key per form open (a retry or a double click places
 * one order); a refusal that names a code means nothing was placed, so the next attempt gets a fresh key. When the
 * total changed the page re-prices and asks again, it never places at a total the agent did not see.
 */
export function useOrderSubmit(args: SubmitArgs): OrderSubmit {
  const navigate = useNavigate();
  const key = useRef(crypto.randomUUID());
  const opened = useRef<string | null>(null);
  const [refusalId, setRefusalId] = useState<string | null>(null);
  const [changedFrom, setChangedFrom] = useState<number | null>(null);
  const edit = args.target.kind === 'edit';
  const write = useOrderWrite({
    write: async () => {
      setRefusalId(null);
      setChangedFrom(null);
      opened.current = await runWrite(args, key.current);
    },
    doneId: edit ? 'order-ops.form-edit-saved' : 'order-ops.form-created',
    onDone: () => {
      if (opened.current !== null) void navigate({ to: COD_ORDER_ROUTES.detail, params: { orderId: opened.current } });
    },
    onRefused: (messageId) => {
      setRefusalId(messageId);
      const outcome = refusalOutcomeOf(messageId);
      if (outcome.freshKey) key.current = crypto.randomUUID();
      if (!outcome.asksAgain) return;
      setChangedFrom(args.pricing.total);
      args.refreshPricing();
    },
  });
  return {
    submit: () => {
      write.mutate();
    },
    pending: write.isPending,
    refusalId,
    changedFrom,
  };
}
