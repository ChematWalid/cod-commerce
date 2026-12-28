import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES } from '@cod/shared';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useOrderWrite } from '../../order-detail/hooks/use-order-write';
import type { PickedUnits } from '../../order-detail/model/line-picks';
import type { OrderForm } from '../model/form';
import type { PricingView } from '../model/pricing';
import { type Attempt, attemptOf, EXCHANGE_AMOUNTS_CHANGED_MESSAGE_ID, refusalOutcomeOf } from '../model/refusal';
import { duplicateBodyOf, editBodyOf, type EditRights, exchangeBodyOf, placementOf } from '../model/requests';
import { createOrder, duplicateOrder, editOrder, placeExchange } from '../queries';

/** What the submit does: a new order, a copy of an order, an exchange of one, or a change to an order. */
export type SubmitTarget =
  | { readonly kind: 'create'; readonly storeId: string }
  | { readonly kind: 'duplicate'; readonly sourceId: string }
  | { readonly kind: 'exchange'; readonly sourceId: string; readonly returned: readonly PickedUnits[] }
  | { readonly kind: 'edit'; readonly orderId: string; readonly rights: EditRights };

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

/** The exchange's body at the quoted amounts; the button waits for the quote, so both are there. */
const exchangeRequestOf = ({ form, pricing }: SubmitArgs, { returned }: Extract<SubmitTarget, { kind: 'exchange' }>) =>
  exchangeBodyOf(form, returned, { total: pricing.total ?? 0, credit: pricing.amounts?.credit ?? 0 });

/** Runs the write of the form's target and returns the id of the order the page then opens. */
async function runWrite(args: SubmitArgs, key: string): Promise<string> {
  const { scope, target, form, pricing } = args;
  const expectedTotal = pricing.total ?? 0;
  if (target.kind === 'create') {
    const input = { ...placementOf(target.storeId, form), expectedTotal };
    return (await createOrder(scope, input, key)).id;
  }
  if (target.kind === 'duplicate') {
    return (await duplicateOrder(scope, target.sourceId, duplicateBodyOf(form), key)).id;
  }
  if (target.kind === 'exchange') {
    return (await placeExchange(scope, target.sourceId, exchangeRequestOf(args, target), key)).id;
  }
  await editOrder(scope, target.orderId, editBodyOf(form, expectedTotal, target.rights));
  return target.orderId;
}

/** What the server said last, and the key of the attempt: a coded refusal placed nothing, so the next one is new. */
function useRefusal({ target, pricing, refreshPricing }: SubmitArgs) {
  const attempt = useRef<Attempt | null>(null);
  const [refusalId, setRefusalId] = useState<string | null>(null);
  const [changedFrom, setChangedFrom] = useState<number | null>(null);
  const exchange = target.kind === 'exchange';
  return {
    attempt,
    refusalId,
    changedFrom,
    clear: (): void => {
      setRefusalId(null);
      setChangedFrom(null);
    },
    refused: (messageId: string): void => {
      const outcome = refusalOutcomeOf(messageId);
      if (outcome.freshKey) attempt.current = null;
      // An exchange may be refused because the order moved on: its amounts and its lines are read again.
      if (outcome.asksAgain || (exchange && outcome.freshKey)) refreshPricing();
      const moved = exchange && outcome.asksAgain;
      setRefusalId(moved ? EXCHANGE_AMOUNTS_CHANGED_MESSAGE_ID : messageId);
      if (outcome.asksAgain && !exchange) setChangedFrom(pricing.total);
    },
  };
}

/**
 * Submits the form with the amounts the agent saw. A retry or a double click keeps the idempotency key, so it places
 * one order; an exchange takes a new key when its body changes. When an amount changed the page re-prices and asks
 * again, it never places at an amount the agent did not see.
 */
export function useOrderSubmit(args: SubmitArgs): OrderSubmit {
  const navigate = useNavigate();
  const opened = useRef<string | null>(null);
  const refusal = useRefusal(args);
  const write = useOrderWrite({
    write: async () => {
      refusal.clear();
      const { target } = args;
      const body = target.kind === 'exchange' ? JSON.stringify(exchangeRequestOf(args, target)) : '';
      refusal.attempt.current = attemptOf(refusal.attempt.current, body, () => crypto.randomUUID());
      opened.current = await runWrite(args, refusal.attempt.current.key);
    },
    doneId: args.target.kind === 'edit' ? 'order-ops.form-edit-saved' : 'order-ops.form-created',
    onDone: () => {
      if (opened.current !== null) void navigate({ to: COD_ORDER_ROUTES.detail, params: { orderId: opened.current } });
    },
    onRefused: refusal.refused,
  });
  return {
    submit: () => {
      write.mutate();
    },
    pending: write.isPending,
    refusalId: refusal.refusalId,
    changedFrom: refusal.changedFrom,
  };
}
