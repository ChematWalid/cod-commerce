import { Arrow, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { Money } from '../../order-detail/components/atoms';
import {
  ORDER_FORM_ERROR_TEST_ID,
  ORDER_FORM_NO_PRICE_TODAY_TEST_ID,
  ORDER_FORM_REASON_TEST_ID,
  ORDER_FORM_SUBMIT_TEST_ID,
  ORDER_FORM_TOTAL_CHANGED_TEST_ID,
  ORDER_FORM_TOTAL_TEST_ID,
} from '../constants';
import type { FormBinding } from '../hooks/use-order-form';
import type { OrderSubmit } from '../hooks/use-order-submit';
import type { PricingView } from '../model/pricing';
import { noticeIdsOf } from '../model/refusal';

const EMPTY_VALUE = '—';

function MoneyRow({
  labelId,
  amount,
  strong = false,
  testId,
}: {
  readonly labelId: string;
  readonly amount: number | null;
  readonly strong?: boolean;
  readonly testId?: string;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? 'text-base font-semibold' : 'text-sm'}`}>
      <dt>{i18n._(labelId)}</dt>
      <dd data-testid={testId}>{amount === null ? EMPTY_VALUE : <Money amount={amount} />}</dd>
    </div>
  );
}

/** The server's money for the form: delivery, discounts, the change of an edit, and the total. */
function Totals({
  pricing,
  totalLabelId = 'order-ops.form-total',
}: Pick<SummaryCardProps, 'pricing' | 'totalLabelId'>): ReactNode {
  const { i18n } = useLingui();
  const busy = pricing.status === 'pending';
  return (
    <dl aria-live="polite" aria-busy={busy} className={`grid gap-2 ${busy ? 'opacity-60' : ''}`}>
      <MoneyRow labelId="order-ops.form-delivery" amount={pricing.shipping} />
      {pricing.discounts !== null && pricing.discounts > 0 && (
        <MoneyRow labelId="order-ops.form-discounts" amount={-pricing.discounts} />
      )}
      <MoneyRow labelId={totalLabelId} amount={pricing.total} strong testId={ORDER_FORM_TOTAL_TEST_ID} />
      {pricing.delta !== null && pricing.delta !== 0 && (
        <div className="text-muted-foreground flex items-center justify-between gap-3 text-xs">
          <dt>{i18n._('order-ops.form-change')}</dt>
          <dd>
            <Money amount={pricing.delta} />
          </dd>
        </div>
      )}
    </dl>
  );
}

interface ShippingFieldProps {
  readonly binding: FormBinding;
}

/** A typed delivery price, offered only when the server lists the caller as allowed to type one. */
function ShippingField({ binding }: ShippingFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('order-ops.form-shipping-override')}
      hint={i18n._('order-ops.form-shipping-override-hint')}
      inputMode="numeric"
      dir="ltr"
      value={binding.form.shippingOverride}
      errorId={binding.errorOf('shipping')}
      onChange={(event) => {
        binding.patch({ shippingOverride: event.target.value });
      }}
      onBlur={binding.touch('shipping')}
    />
  );
}

/** Says the total moved: what the agent saw, what it is now, and that nothing was placed. */
function TotalChanged({ from, to }: { readonly from: number | null; readonly to: number | null }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div
      role="status"
      data-testid={ORDER_FORM_TOTAL_CHANGED_TEST_ID}
      className="border-warning bg-warning/10 rounded-md border-s-4 p-3 text-sm text-pretty"
    >
      <p className="font-medium">{i18n._('order-ops.form-total-changed-title')}</p>
      <p>
        {from !== null && to !== null ? (
          <>
            <Money amount={from} /> <Arrow /> <Money amount={to} />.{' '}
          </>
        ) : null}
        {i18n._('order-ops.form-total-changed-body')}
      </p>
    </div>
  );
}

interface SummaryCardProps {
  readonly binding: FormBinding;
  readonly pricing: PricingView;
  readonly submit: OrderSubmit;
  /** Why the button is disabled, as a catalogue id; null when it is not. */
  readonly blockId: string | null;
  readonly mayTypeShipping: boolean;
  readonly submitLabelId: string;
  /** The bold line's label, where "Total" would read as the cash to collect (an exchange). */
  readonly totalLabelId?: string;
  readonly extra?: ReactNode;
}

function NoPriceToday(): ReactNode {
  const { i18n } = useLingui();
  return (
    <p
      role="status"
      data-testid={ORDER_FORM_NO_PRICE_TODAY_TEST_ID}
      className="text-muted-foreground text-sm text-pretty"
    >
      {i18n._('order-ops.form-no-price-today')}
    </p>
  );
}

/** What the server said about the delivery, the total and the last attempt, each announced as it appears. */
function Notices({ pricing, submit }: Pick<SummaryCardProps, 'pricing' | 'submit'>): ReactNode {
  const { i18n } = useLingui();
  const { pricing: pricingId, refusal } = noticeIdsOf(pricing, submit.refusalId);
  return (
    <>
      {submit.changedFrom !== null && <TotalChanged from={submit.changedFrom} to={pricing.total} />}
      {pricingId !== null && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(pricingId)}
        </p>
      )}
      {refusal !== null && (
        <p role="alert" data-testid={ORDER_FORM_ERROR_TEST_ID} className="text-destructive text-sm">
          {i18n._(refusal)}
        </p>
      )}
    </>
  );
}

/** The total the agent is about to commit to, the reason they cannot yet, and the one primary action. */
export function SummaryCard(props: SummaryCardProps): ReactNode {
  const { i18n } = useLingui();
  const reasonId = useId();
  const { pricing, submit, blockId } = props;
  return (
    <div className="grid gap-4">
      <Totals pricing={pricing} totalLabelId={props.totalLabelId} />
      {!pricing.hasPriceToday && <NoPriceToday />}
      {props.extra}
      {props.mayTypeShipping && <ShippingField binding={props.binding} />}
      <Notices pricing={pricing} submit={submit} />
      {blockId !== null && (
        <p id={reasonId} data-testid={ORDER_FORM_REASON_TEST_ID} className="text-muted-foreground text-sm text-pretty">
          {i18n._(blockId)}
        </p>
      )}
      <Button
        type="button"
        className="min-h-11 w-full"
        data-testid={ORDER_FORM_SUBMIT_TEST_ID}
        disabled={blockId !== null || submit.pending}
        aria-busy={submit.pending}
        aria-describedby={blockId === null ? undefined : reasonId}
        onClick={submit.submit}
      >
        {i18n._(props.submitLabelId)}
      </Button>
    </div>
  );
}
