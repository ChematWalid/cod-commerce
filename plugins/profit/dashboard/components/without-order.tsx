import type { ReactNode } from 'react';
import { Apart } from './apart';
import { ProfitAmount } from './row-figures';

interface WithoutOrderProps {
  readonly amount: number | undefined;
  readonly noteId: string;
}

export function WithoutOrder({ amount = 0, noteId }: WithoutOrderProps): ReactNode {
  if (amount === 0) return null;
  return (
    <Apart titleId="profit.without-order" noteId={noteId}>
      <p className="text-sm">
        <ProfitAmount amount={amount} />
      </p>
    </Apart>
  );
}
