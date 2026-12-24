import { COD_ORDER_ROUTES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ExchangeMoneyList } from '../../order-detail/components/exchange-money';
import { LinePicker } from '../../order-detail/components/line-picker';
import type { PickLine, Picks } from '../../order-detail/model/line-picks';
import { EXCHANGE_RETURNED_TEST_ID } from '../constants';
import type { PricingView } from '../model/pricing';
import { Section } from './order-form-view';

interface ReturnedSectionProps {
  readonly lines: readonly PickLine[];
  readonly picks: Picks;
  readonly disabled: boolean;
  readonly onChange: (picks: Picks) => void;
}

/** "What comes back?": nothing is chosen until the agent chooses it (D5319). */
export function ReturnedSection(props: ReturnedSectionProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={EXCHANGE_RETURNED_TEST_ID}>
      <Section titleId="order-ops.exchange-returned-title">
        <p className="text-muted-foreground text-sm text-pretty">{i18n._('order-ops.exchange-returned-hint')}</p>
        <LinePicker {...props} labelId="order-ops.exchange-returned-title" />
      </Section>
    </div>
  );
}

/** Which order this exchanges, and the server's credit and amounts once it has priced the form. */
export function ExchangeSummary({
  originalId,
  originalNumber,
  pricing,
}: {
  readonly originalId: string;
  readonly originalNumber: string;
  readonly pricing: PricingView;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="border-border grid gap-2 border-t pt-3" aria-live="polite">
      <Link
        to={COD_ORDER_ROUTES.detail}
        params={{ orderId: originalId }}
        className="inline-flex min-h-11 w-fit items-center gap-1.5 text-sm underline"
      >
        {i18n._('order-ops.exchange-of-order')} <bdi dir="ltr">{originalNumber}</bdi>
      </Link>
      {pricing.status === 'ready' && pricing.amounts !== undefined && (
        <ExchangeMoneyList money={{ ...pricing.amounts, state: 'pending' }} />
      )}
    </div>
  );
}
