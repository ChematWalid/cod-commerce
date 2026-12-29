import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { AcceptanceState } from '../../hooks/use-acceptance';
import { asksCash, type QuoteView, typedCashOf } from '../../model/acceptance';
import { Money } from '../atoms';

type Filled = Pick<AcceptanceState, 'quote' | 'change' | 'isPending'> & {
  readonly form: NonNullable<AcceptanceState['form']>;
  readonly draft: NonNullable<AcceptanceState['draft']>;
};

const useAmountText = () => {
  const { i18n } = useLingui();
  return (amount: number): string => isolateName(formatDzdAmount(amount, i18n.locale));
};

function QuoteFailed({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3">
      <p className="text-destructive text-sm">{i18n._('order-ops.acceptance-amounts-failed')}</p>
      <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
        {i18n._('order-ops.retry')}
      </Button>
    </div>
  );
}

function ExchangeAmounts({ view }: { readonly view: QuoteView }): ReactNode {
  const { i18n } = useLingui();
  if (view.status === 'waiting') {
    return (
      <p role="status" aria-busy="true" className="text-muted-foreground text-sm">
        {i18n._('order-ops.acceptance-amounts-waiting')}
      </p>
    );
  }
  if (view.status !== 'ready') return null;
  const rows = [
    ['order-ops.exchange-collected', view.quote.collect],
    ['order-ops.acceptance-owed', view.quote.owed],
  ] as const;
  return (
    <dl className="grid gap-2" aria-live="polite">
      {rows.map(([labelId, amount]) => (
        <div key={labelId} className="flex items-center justify-between gap-3 text-sm">
          <dt>{i18n._(labelId)}</dt>
          <dd className="font-medium">
            <Money amount={amount} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function CashField({ form, draft, quote: { view }, change, isPending }: Filled): ReactNode {
  const { i18n } = useLingui();
  const amountText = useAmountText();
  const isPaidOnly = form.asks === 'cash-only';
  const quoted = view.status === 'ready' ? view.quote.collect : null;
  const hint = isPaidOnly
    ? i18n._('order-ops.acceptance-shipping-hint', { amount: amountText(form.shipping) })
    : quoted === null
      ? undefined
      : i18n._('order-ops.acceptance-cash-hint', { amount: amountText(quoted) });
  const cash = typedCashOf(draft);
  return (
    <>
      <TextField
        label={i18n._(isPaidOnly ? 'order-ops.acceptance-paid' : 'order-ops.acceptance-cash')}
        suffix={i18n._('order-ops.detail-discount-unit')}
        inputMode="numeric"
        autoComplete="off"
        className="min-h-11"
        value={draft.cash}
        disabled={isPending}
        onChange={(event) => {
          change({ cash: event.target.value });
        }}
        {...(hint === undefined ? {} : { hint })}
      />
      {quoted !== null && cash !== null && cash !== quoted && (
        <p role="status" className="text-sm text-pretty">
          {i18n._('order-ops.acceptance-cash-differs')}
        </p>
      )}
    </>
  );
}

export function AcceptanceMoney(props: Filled): ReactNode {
  const { form, quote } = props;
  return (
    <>
      {asksCash(form) ? <CashField {...props} /> : <ExchangeAmounts view={quote.view} />}
      {quote.view.status === 'failed' && <QuoteFailed onRetry={quote.retry} />}
    </>
  );
}
