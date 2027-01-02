import { useLingui } from '@lingui/react';
import type { ReactNode, Ref } from 'react';
import type { HomeWallet } from '../hooks/use-home-wallet';
import { HOME_CURRENCY, signOf } from '../model/amount';
import { isOrderLeftOut } from '../model/collection-form';
import type { CollectionPartProps } from './collection-reasons';
import { AmountField, WalletField } from './entry-fields';
import { OrderTicks } from './held-order-picker';
import { ReceivedOnField } from './received-on';

interface CollectionOptionsProps extends CollectionPartProps {
  readonly wallet: HomeWallet;
  readonly openCharges: string;
  readonly ordersInIt: Ref<HTMLFieldSetElement>;
  readonly today: string;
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

type OrdersProps = Pick<CollectionOptionsProps, 'form' | 'held' | 'ordersInIt' | 'onChange'>;

function OrdersInIt({ form, held, ordersInIt, onChange }: OrdersProps): ReactNode {
  return (
    <OrderTicks
      fieldset={ordersInIt}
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
  const { wallet, onChange } = props;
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
        <ReceivedOnField {...props} />
        <ChargesField {...props} />
        <OrdersInIt {...props} />
      </div>
    </details>
  );
}
