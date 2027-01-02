import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierHeldOrderView, CollectionPreviewView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { HeldOrders } from '../hooks/use-held-orders';
import { HOME_CURRENCY } from '../model/amount';
import { DIFFERENCE_IDS } from '../model/charge-entries';
import {
  type CollectionForm,
  type CollectionProblems,
  directionOf,
  isOrderLeftOut,
  reasonsFor,
} from '../model/collection-form';
import { Money } from './atoms';
import { AmountField } from './entry-fields';
import { OrderTicks } from './held-order-picker';

export interface CollectionPartProps {
  readonly form: CollectionForm;
  readonly held: HeldOrders;
  readonly problems: CollectionProblems;
  readonly onChange: (change: Partial<CollectionForm>) => void;
}

interface CollectionReasonsProps extends CollectionPartProps {
  readonly preview: CollectionPreviewView | undefined;
  readonly onSeeOrdersInIt: () => void;
}

function UnpaidParcels({ form, held, onChange, onSeeOrdersInIt }: Omit<CollectionReasonsProps, 'preview'>): ReactNode {
  const { i18n } = useLingui();
  const included = held.orders.filter((order) => !isOrderLeftOut(order, form.isLeftOut));
  return (
    <OrderTicks
      legendId="finance.reason-missing-parcels"
      hintId="finance.missing-parcels-hint"
      held={held}
      orders={included}
      isTicked={({ id }) => form.isUnpaid[id] === true}
      onTick={({ id }: CarrierHeldOrderView, isTicked) => {
        onChange({ isUnpaid: { ...form.isUnpaid, [id]: isTicked } });
      }}
    >
      <div>
        <TapButton variant="outline" onClick={onSeeOrdersInIt}>
          {i18n._('finance.leave-orders-out')}
        </TapButton>
      </div>
    </OrderTicks>
  );
}

export function CollectionReasons({ preview, ...part }: CollectionReasonsProps): ReactNode {
  const { i18n } = useLingui();
  const direction = directionOf(preview);
  if (preview === undefined || direction === null) return null;
  const { form, problems, onChange } = part;
  return (
    <section aria-label={i18n._('finance.why-different')} className="grid grid-cols-1 gap-3 rounded-lg border p-3">
      <p className="text-sm font-medium">
        <Money amount={preview.difference} />{' '}
        {i18n._(direction === 'minus' ? 'finance.less-than-expected' : 'finance.more-than-expected')}
      </p>
      {direction === 'plus' && <p className="text-muted-foreground text-xs">{i18n._('finance.more-hint')}</p>}
      {reasonsFor(direction).map((category) => (
        <AmountField
          key={category}
          labelId={DIFFERENCE_IDS[category]}
          value={form.reasons[category] ?? ''}
          currency={HOME_CURRENCY}
          problemId={problems[category]}
          onChange={(text) => {
            onChange({ reasons: { ...form.reasons, [category]: text } });
          }}
        />
      ))}
      {direction === 'minus' && <UnpaidParcels {...part} />}
      <p role="status" className="text-sm">
        {preview.unexplained === 0 ? (
          i18n._('finance.all-explained')
        ) : (
          <>
            {i18n._('finance.still-unexplained')} <Money amount={preview.unexplained} />
          </>
        )}
      </p>
    </section>
  );
}
