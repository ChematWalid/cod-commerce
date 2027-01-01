import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { separatorOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { orderNumbersOf, unknownEndsOf } from '../model/errors';

interface UnknownEndsProps {
  readonly error: unknown;
  readonly onLeaveOut: (ids: readonly string[]) => void;
}

export function UnknownEnds({ error, onLeaveOut }: UnknownEndsProps): ReactNode {
  const { i18n } = useLingui();
  const orders = unknownEndsOf(error);
  if (orders.length === 0) return null;
  return (
    <div className="grid justify-items-start gap-2 text-sm">
      <p>{i18n._('finance.unknown-ends', { orders: orderNumbersOf(orders, separatorOf(i18n.locale)) })}</p>
      <TapButton
        variant="outline"
        onClick={() => {
          onLeaveOut(orders.map(({ id }) => id));
        }}
      >
        {i18n._('finance.leave-these-out')}
      </TapButton>
    </div>
  );
}
