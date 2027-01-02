import { DateField } from '@cod/plugin-merchant-shell/shell-api';
import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import type { HomeWallet } from '../hooks/use-home-wallet';
import { HOME_CURRENCY, signOf } from '../model/amount';
import { isOrderLeftOut } from '../model/collection-form';
import type { CollectionPartProps } from './collection-reasons';
import { AmountField, NoteField, WalletField } from './entry-fields';
import { OrderTicks } from './held-order-picker';

interface CollectionOptionsProps extends CollectionPartProps {
  readonly wallet: HomeWallet;
  readonly openCharges: string;
}

type ChargesProps = Pick<CollectionOptionsProps, 'form' | 'problems' | 'openCharges' | 'onChange'>;

function ChargesField({ form, problems, openCharges, onChange }: ChargesProps): ReactNode {
  const { i18n } = useLingui();
  const sign = signOf(openCharges);
  if (sign === 'none') return null;
  return (
    <AmountField
      labelId={sign === 'plus' ? 'finance.charges-taken-out' : 'finance.charges-added'}
      hint={i18n._('finance.charges-hint')}
      value={form.charges}
      currency={HOME_CURRENCY}
      problemId={problems.charges}
      onChange={(charges) => {
        onChange({ charges });
      }}
    />
  );
}

function OrdersInIt({ form, held, onChange }: Pick<CollectionPartProps, 'form' | 'held' | 'onChange'>): ReactNode {
  return (
    <OrderTicks
      legendId="finance.orders-in-it"
      hintId="finance.orders-in-it-hint"
      held={held}
      orders={held.orders}
      isTicked={(order) => !isOrderLeftOut(order, form.isLeftOut)}
      onTick={({ id }, isTicked) => {
        onChange({ isLeftOut: { ...form.isLeftOut, [id]: !isTicked } });
      }}
    />
  );
}

export function CollectionOptions(props: CollectionOptionsProps): ReactNode {
  const { i18n } = useLingui();
  const { form, wallet, onChange } = props;
  const [today] = useState(() => dayOf(new Date(), BUSINESS_TIME_ZONE));
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">
        {i18n._('finance.more-options')}
      </summary>
      <div className="grid grid-cols-1 gap-4 pt-2">
        <WalletField
          labelId="finance.into-wallet"
          noneId="finance.not-into-wallet"
          wallets={wallet.wallets}
          chosen={wallet.chosen}
          onChange={(walletId) => {
            onChange({ walletId });
          }}
        />
        <DateField
          label={i18n._('finance.received-on')}
          value={form.receivedOn === '' ? today : form.receivedOn}
          max={today}
          onChange={(day = today) => {
            onChange({ receivedOn: day === today ? '' : day });
          }}
        />
        <ChargesField {...props} />
        <OrdersInIt {...props} />
        <NoteField
          note={form.note}
          isNeeded={false}
          onChange={(note) => {
            onChange({ note });
          }}
        />
      </div>
    </details>
  );
}
