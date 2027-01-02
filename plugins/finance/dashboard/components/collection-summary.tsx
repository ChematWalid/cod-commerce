import { Fact, CountText } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierHeldView, CollectionPreviewView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { signOf } from '../model/amount';
import { CARRIER_CHARGES, Money, SignedMoney } from './atoms';

const EXPECTED = { plus: '', minus: 'finance.you-owe', none: '' } as const;

export function WorkingOut({ isShown }: { readonly isShown: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p role="status" className="text-muted-foreground text-sm empty:hidden">
      {isShown && i18n._('finance.working-out')}
    </p>
  );
}

export function CollectionSummary({ preview }: { readonly preview: CollectionPreviewView | undefined }): ReactNode {
  if (preview === undefined) return null;
  return (
    <dl className="bg-card grid grid-cols-2 gap-3 rounded-lg border p-3">
      <Fact labelId="finance.cash-covered">
        <Money amount={preview.coveredAmount} />
      </Fact>
      <Fact labelId="finance.orders-title">
        <CountText count={preview.orderCount} />
      </Fact>
      <Fact labelId="finance.charges-in-it">
        <SignedMoney amount={preview.charges} words={CARRIER_CHARGES} />
      </Fact>
      <Fact labelId="finance.expected">
        <SignedMoney amount={preview.expectedAmount} words={EXPECTED} />
      </Fact>
    </dl>
  );
}

export function HeldChanged({ held }: { readonly held: CarrierHeldView | null }): ReactNode {
  const { i18n } = useLingui();
  if (held === null) return null;
  return (
    <div role="alert" className="grid gap-1 rounded-lg border p-3 text-sm">
      <p className="font-medium">{i18n._('finance.amount-changed')}</p>
      <p>
        {i18n._('finance.held-now')} <Money amount={held.held} /> · {i18n._('finance.orders')}{' '}
        <CountText count={held.orderCount} />
      </p>
      {signOf(held.openCharges) !== 'none' && (
        <p>
          {i18n._('finance.charges-now')} <SignedMoney amount={held.openCharges} words={CARRIER_CHARGES} />
        </p>
      )}
      <p>{i18n._('finance.check-and-record-again')}</p>
    </div>
  );
}
