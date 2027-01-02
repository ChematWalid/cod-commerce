import { COD_ORDER_ROUTES, formatAmount } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PLAINTEXT_STYLE } from './address-text';
import { LtrRun } from './ltr-run';

/** A name someone typed, in its own direction inside any text. */
export function NameText({ children }: { readonly children: string }): ReactNode {
  return (
    <bdi style={PLAINTEXT_STYLE} className="[overflow-wrap:anywhere]">
      {children}
    </bdi>
  );
}

/** A count in the display language; `sign` stands before it. */
export function CountText({ count, sign = '' }: { readonly count: number; readonly sign?: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="whitespace-nowrap tabular-nums">
      <LtrRun>{`${sign}${formatAmount(count, i18n.locale)}`}</LtrRun>
    </span>
  );
}

/** A link in running text to an order's page, at the touch target's height. */
export function OrderTextLink({ orderId, children }: { readonly orderId: string; readonly children: ReactNode }) {
  return (
    <Link
      to={COD_ORDER_ROUTES.detail}
      params={{ orderId }}
      className="-my-2 inline-flex min-h-11 items-center underline underline-offset-2"
    >
      {children}
    </Link>
  );
}
