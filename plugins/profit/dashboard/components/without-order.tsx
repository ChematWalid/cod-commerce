import type { WithoutOrderView } from '@cod/shared';
import type { ReactNode } from 'react';
import { Apart } from './apart';
import { ProfitAmount } from './row-figures';

interface WithoutOrderProps {
  readonly without: WithoutOrderView | undefined;
  readonly noteId: string;
}

export function WithoutOrder({ without, noteId }: WithoutOrderProps): ReactNode {
  if (without === undefined || (without.profit === 0 && !without.incomplete)) return null;
  return (
    <Apart titleId="profit.without-order" noteId={noteId}>
      <p className="text-sm">
        <ProfitAmount amount={without.profit} isIncomplete={without.incomplete} />
      </p>
    </Apart>
  );
}
