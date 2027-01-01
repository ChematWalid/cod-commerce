import { ConfirmDeleteDialog, LtrRun, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import type { OrderDetailDiscountDto, OrderDetailDto } from '../dto';
import { useOrderWrite } from '../hooks/use-order-write';
import { collectedLineOf } from '../model/collected-cash';
import { orderExchangeMoneyOf } from '../model/exchange-money';
import { removeOrderDiscount } from '../writes';
import { Money } from './atoms';
import { ExchangeMoneyList } from './exchange-money';

const REMOVE_DIALOG_IDS = {
  title: 'order-ops.detail-discount-remove-title',
  body: 'order-ops.detail-discount-remove-body',
  cancel: 'order-ops.cancel',
  confirm: 'order-ops.detail-discount-remove',
};

interface DiscountLineProps {
  readonly discount: OrderDetailDiscountDto;
  readonly actorName: string | null;
  readonly canRemove: boolean;
  readonly onRemove: (discount: OrderDetailDiscountDto) => void;
}

function DiscountTitle({ discount, actorName }: Pick<DiscountLineProps, 'discount' | 'actorName'>): ReactNode {
  const { i18n } = useLingui();
  const manual = discount.kind === 'manual';
  return (
    <div className="grid min-w-0 gap-0.5">
      <span className="text-sm">
        {manual ? i18n._('order-ops.detail-discount-manual') : i18n._('order-ops.detail-discount-offer')}
        {discount.code !== null && (
          <>
            {' '}
            <LtrRun>{discount.code}</LtrRun>
          </>
        )}
      </span>
      {manual && (
        <span className="text-muted-foreground text-xs break-words">
          <bdi>{discount.note}</bdi>
          {actorName !== null && (
            <>
              {' · '}
              <bdi>{actorName}</bdi>
            </>
          )}
        </span>
      )}
    </div>
  );
}

function RemoveButton({ discount, onRemove }: Pick<DiscountLineProps, 'discount' | 'onRemove'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      type="button"
      variant="ghost"
      className="min-h-11"
      aria-label={i18n._('order-ops.detail-discount-remove-named', { note: discount.note ?? '' })}
      onClick={() => {
        onRemove(discount);
      }}
    >
      {i18n._('order-ops.detail-discount-remove')}
    </Button>
  );
}

function DiscountLine({ discount, actorName, canRemove, onRemove }: DiscountLineProps): ReactNode {
  return (
    <div className="flex items-start justify-between gap-3">
      <DiscountTitle discount={discount} actorName={actorName} />
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-sm">
          <Money amount={-discount.amount} />
        </span>
        {discount.kind === 'manual' && canRemove && <RemoveButton discount={discount} onRemove={onRemove} />}
      </div>
    </div>
  );
}

/** Removing a manual discount: the one being asked about, and the write that removes it at the total on screen. */
function useRemoveDiscount(scope: StoreScope | null, orderId: string, total: number) {
  const [removing, setRemoving] = useState<OrderDetailDiscountDto | null>(null);
  const remove = useOrderWrite({
    write: (discountId: string) => removeOrderDiscount(scope, orderId, discountId, total),
    doneId: 'order-ops.detail-discount-removed',
    onDone: () => {
      setRemoving(null);
    },
  });
  return { removing, ask: setRemoving, pending: remove.isPending, confirm: remove.mutate };
}

/** A label and an amount on one line. */
function MoneyLine({
  labelId,
  extra,
  amount,
  strong = false,
}: {
  readonly labelId: string;
  readonly extra?: ReactNode;
  readonly amount: number;
  readonly strong?: boolean;
}) {
  const { i18n } = useLingui();
  return (
    <div className={`flex items-center justify-between gap-3 ${strong ? 'text-base font-semibold' : 'text-sm'}`}>
      <span>
        {i18n._(labelId)}
        {extra}
      </span>
      <Money amount={amount} />
    </div>
  );
}

function RemoveDialog({ removal }: { readonly removal: ReturnType<typeof useRemoveDiscount> }): ReactNode {
  return (
    <ConfirmDeleteDialog
      item={removal.removing}
      nameOf={(discount) => discount.note ?? ''}
      messageIds={REMOVE_DIALOG_IDS}
      pending={removal.pending}
      onConfirm={(discount) => {
        if (discount.id !== null) removal.confirm(discount.id);
      }}
      onClose={() => {
        removal.ask(null);
      }}
    />
  );
}

interface TotalsCardProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly ready: boolean;
}

/** The order's money: goods, each discount (a manual one can be removed), delivery, the total and the cash collected where it differs. */
export function TotalsCard({ order, scope, ready }: TotalsCardProps): ReactNode {
  const { i18n } = useLingui();
  const removal = useRemoveDiscount(scope, order.id, order.totals.total);
  const canRemove = ready && order.allowedActions.includes('discount');
  const { totals } = order;
  const money = orderExchangeMoneyOf(order);
  const collected = collectedLineOf(order);
  const manualShipping =
    totals.shippingPriceSource === 'manual' ? (
      <span className="text-muted-foreground ms-2 text-xs">{i18n._('order-ops.detail-shipping-manual')}</span>
    ) : null;
  return (
    <div className="grid gap-3">
      <MoneyLine labelId="order-ops.detail-subtotal" amount={totals.subtotal} />
      {order.discounts.map((discount) => (
        <DiscountLine
          key={discount.id ?? `${discount.kind}-${discount.offerId ?? ''}`}
          discount={discount}
          actorName={order.people.find((person) => person.id === discount.actorId)?.name ?? null}
          canRemove={canRemove}
          onRemove={removal.ask}
        />
      ))}
      <MoneyLine labelId="order-ops.detail-shipping" extra={manualShipping} amount={totals.shipping} />
      <div className="border-border border-t pt-3">
        <MoneyLine
          strong
          labelId={money || collected ? 'order-ops.exchange-total' : 'order-ops.detail-total'}
          amount={totals.total}
        />
      </div>
      {collected && <MoneyLine strong labelId={collected.labelId} amount={collected.amount} />}
      {money && <ExchangeMoneyList money={money} />}
      <RemoveDialog removal={removal} />
    </div>
  );
}
