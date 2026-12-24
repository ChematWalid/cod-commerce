import { idSchema, ORDER_CREATE_TEST_ID } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { FormFrame, FormLoading, FormNotice } from '../components/form-frame';
import { FormSelect } from '../components/form-select';
import { OrderFormView } from '../components/order-form-view';
import {
  DUPLICATE_SEARCH_KEY,
  EDIT_BLOCKED_TEST_ID,
  EXCHANGE_SEARCH_KEY,
  ORDER_CREATE_PAGE_ID,
  PHONE_SEARCH_KEY,
} from '../constants';
import { useOrderForm } from '../hooks/use-order-form';
import { useOrderPricing } from '../hooks/use-order-pricing';
import { useOrderSubmit } from '../hooks/use-order-submit';
import { useStoreChoice } from '../hooks/use-store-choice';
import { EMPTY_FORM, fieldErrorsOf } from '../model/form';
import { submitBlockOf } from '../model/pricing';
import { useOrderStore } from '../../order-detail/hooks/use-order-store';
import { DuplicateOrderPage } from './duplicate-order-page';
import { ExchangeOrderPage } from './exchange-order-page';

const NO_LOCKS = { contact: false, destination: false } as const;

/** The store a new order goes to; only asked when the agent can reach more than one. */
function StoreField({
  choice,
  onChoose,
}: {
  readonly choice: ReturnType<typeof useStoreChoice>;
  readonly onChoose: (storeId: string) => void;
}): ReactNode {
  if (choice.stores.length < 2) return null;
  return (
    <FormSelect
      labelId="order-ops.form-store"
      hintId="order-ops.form-store-hint"
      options={choice.stores.map((store) => ({ value: store.id, label: store.name }))}
      value={choice.storeId ?? ''}
      onValue={onChoose}
      onBlur={() => undefined}
    />
  );
}

function NewOrderForm({
  choice,
  phone,
}: {
  readonly choice: ReturnType<typeof useStoreChoice>;
  readonly phone: string;
}): ReactNode {
  const binding = useOrderForm({ ...EMPTY_FORM, phone });
  const storeId = choice.storeId ?? '';
  const { state, scope } = useOrderStore(choice.storeId);
  const { pricing, refresh } = useOrderPricing({ kind: 'quote', scope, storeId, form: binding.form });
  const target = { kind: 'create', storeId } as const;
  const submit = useOrderSubmit({ scope, target, form: binding.form, pricing, refreshPricing: refresh });
  const errors = fieldErrorsOf(binding.form);
  const blockId = submitBlockOf({ hasStore: state === 'ready', errors, pricing, changed: true });
  const onChoose = (id: string): void => {
    // The cart belongs to the store's catalogue: another store starts it again, the buyer stays.
    choice.choose(id);
    binding.patch({ lines: [] });
  };
  return (
    <OrderFormView
      binding={binding}
      scope={scope}
      pricing={pricing}
      submit={submit}
      blockId={blockId}
      locks={NO_LOCKS}
      linesLocked={false}
      mayTypeShipping={false}
      submitLabelId="order-ops.form-create-submit"
      top={<StoreField choice={choice} onChoose={onChoose} />}
    />
  );
}

function NewOrderPage({ phone }: { readonly phone: string }): ReactNode {
  const { i18n } = useLingui();
  const choice = useStoreChoice();
  const noStore = choice.loaded && choice.stores.length === 0;
  return (
    <FormFrame pageId={ORDER_CREATE_PAGE_ID} testId={ORDER_CREATE_TEST_ID} titleId="order-ops.form-create-title">
      {noStore && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._('order-ops.form-no-store')}
        </p>
      )}
      {!noStore && (choice.storeId === undefined ? <FormLoading /> : <NewOrderForm choice={choice} phone={phone} />)}
    </FormFrame>
  );
}

/**
 * `/cod-orders/create`: a new order by hand in the chosen store, a copy of an order (`?duplicate=<id>`) or an
 * exchange of one (`?exchange=<id>`). The cart and buyer are the agent's; every price, offer and total is the server's
 * (ADR 0017, ADR 0004).
 */
export function OrderCreatePage(): ReactNode {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const exchange = search[EXCHANGE_SEARCH_KEY];
  const duplicate = exchange ?? search[DUPLICATE_SEARCH_KEY];
  // The customers page opens the form with the buyer's phone (`?phone=`); the server still validates it on submit.
  const phone = search[PHONE_SEARCH_KEY];
  if (duplicate === undefined)
    return <NewOrderPage phone={typeof phone === 'string' || typeof phone === 'number' ? String(phone) : ''} />;
  // The router reads a number-like value as a number.
  const parsed = idSchema.safeParse(typeof duplicate === 'number' ? String(duplicate) : duplicate);
  if (parsed.success) {
    const Page = exchange === undefined ? DuplicateOrderPage : ExchangeOrderPage;
    return <Page sourceId={parsed.data} />;
  }
  return (
    <FormFrame pageId={ORDER_CREATE_PAGE_ID} testId={ORDER_CREATE_TEST_ID} titleId="order-ops.form-create-title">
      <FormNotice
        titleId="order-ops.detail-not-found-title"
        bodyId="order-ops.detail-not-found-body"
        testId={EDIT_BLOCKED_TEST_ID}
      />
    </FormFrame>
  );
}
