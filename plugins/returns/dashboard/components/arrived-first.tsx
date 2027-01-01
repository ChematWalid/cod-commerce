import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { useArrivedFirst } from '../hooks/use-arrived-first';
import type { ResultLine } from '../model/split';

export interface ArrivedFirstProps {
  readonly scope: StoreScope | null;
  readonly returnId: string;
  readonly line: ResultLine;
  readonly canProcess: boolean;
}

export function ArrivedFirst({ scope, returnId, line, canProcess }: ArrivedFirstProps): ReactNode {
  const { i18n } = useLingui();
  const { choose, pending } = useArrivedFirst(scope, returnId);
  const { variantId, short, paidFirst } = line;
  if (short === undefined && paidFirst === undefined) return null;
  const isPaidFirst = paidFirst !== undefined;
  return (
    <>
      <span className="text-muted-foreground">
        {short !== undefined && i18n._('returns.short', { refused: short.countedAsRefused, paid: short.paidAwaited })}
        {paidFirst !== undefined && i18n._('returns.paid-first', { ...paidFirst })}
      </span>
      {canProcess && (
        <TapButton
          variant="outline"
          className="h-auto justify-self-start py-2 text-start whitespace-normal aria-disabled:opacity-50"
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
          onClick={() => {
            choose({ variantId, first: isPaidFirst ? 'refused' : 'paid' });
          }}
        >
          {isPaidFirst ? i18n._('returns.choose-refused') : i18n._('returns.choose-paid')}
        </TapButton>
      )}
    </>
  );
}
