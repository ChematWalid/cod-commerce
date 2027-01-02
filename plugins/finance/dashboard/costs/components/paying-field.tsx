import type { ReactNode } from 'react';
import { Quiet } from '@cod/plugin-merchant-shell/shell-api';
import { LoadError } from '../../components/list-states';
import { FieldProblem, WalletField } from '../../components/money-fields';
import type { PayingState } from '../hooks/use-paying';

interface PayingFieldProps {
  readonly paying: PayingState;
  readonly problemId?: string | undefined;
  readonly onChange: (walletId: string) => void;
}

export function PayingField({ paying, problemId, onChange }: PayingFieldProps): ReactNode {
  const { answer, mayChoose, wallets, chosen } = paying;
  if (!mayChoose) return <Quiet id="finance.recorded-without-wallet" />;
  if (answer.isError) return <LoadError error={answer.error} onRetry={() => void answer.refetch()} />;
  return (
    <div className="grid gap-1.5">
      <WalletField
        labelId="finance.paid-from"
        wallets={wallets}
        chosen={chosen}
        noneId="finance.without-wallet"
        onChange={onChange}
      />
      <FieldProblem id={problemId} />
    </div>
  );
}
