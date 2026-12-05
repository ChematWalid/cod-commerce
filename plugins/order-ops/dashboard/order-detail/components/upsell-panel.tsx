import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ORDER_UPSELL_TEST_ID } from '../constants';
import type { OfferOptionDto, OfferOptionsDto, OrderDetailDto } from '../dto';
import { useUpsellSwitch } from '../hooks/use-upsell-switch';
import { canSwitchOf, type SwitchStep, unavailableMessageIdOf } from '../model/upsell';
import { useOfferOptions } from '../queries';
import { Count, Money } from './atoms';
import { ConfirmBar, Delta } from './upsell-confirm';
import { CardEmpty, CardError, CardSkeleton, SwitchingNotice } from './states';

function Tag({ messageId }: { readonly messageId: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <span className="border-border text-muted-foreground rounded-full border px-2 text-xs">{i18n._(messageId)}</span>
  );
}

/** The quantity and the tags that say why an option is worth a look. */
function OptionTitle({ option }: { readonly option: OfferOptionDto }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="font-medium">
        <Count value={option.quantity} /> {i18n._('order-ops.upsell-pieces')}
      </span>
      {option.closest && <Tag messageId="order-ops.upsell-closest" />}
      {option.freeDelivery && <Tag messageId="order-ops.upsell-free-delivery" />}
    </div>
  );
}

interface OptionRowProps {
  readonly option: OfferOptionDto;
  readonly step: SwitchStep | null;
  readonly pending: boolean;
  readonly canSwitch: boolean;
  readonly onAsk: (option: OfferOptionDto, trigger: HTMLElement) => void;
  readonly onCancel: () => void;
}

/** What a row says about its total: the option's price and delta, or the price the agent is being asked to confirm. */
function OptionPrice({ option, step }: Pick<OptionRowProps, 'option' | 'step'>): ReactNode {
  const { i18n } = useLingui();
  const shown = step ?? { total: option.total, delta: option.delta };
  return (
    <div className="grid gap-0.5 text-sm">
      <span className="font-semibold">
        <Money amount={shown.total} />
      </span>
      <span className="text-muted-foreground text-xs">
        <Delta delta={shown.delta} /> {i18n._('order-ops.upsell-delta-suffix')}
      </span>
    </div>
  );
}

/** One option: its price and delta, and the Switch that asks before it writes. */
function OptionRow({ option, step, pending, canSwitch, onAsk, onCancel }: OptionRowProps): ReactNode {
  const { i18n } = useLingui();
  const asking = step !== null;
  return (
    <div className="border-border grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="grid gap-1">
        <OptionTitle option={option} />
        <OptionPrice option={option} step={step} />
      </div>
      {canSwitch && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          aria-expanded={asking}
          aria-label={i18n._('order-ops.upsell-switch-named', { quantity: String(option.quantity) })}
          onClick={(event) => {
            if (asking) onCancel();
            else onAsk(option, event.currentTarget);
          }}
        >
          {i18n._('order-ops.upsell-switch')}
        </Button>
      )}
    </div>
  );
}

interface OptionListProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly offers: OfferOptionsDto;
  readonly onStale: () => void;
}

/** The order as it stands: its quantity and total, the baseline every delta is measured from. */
function NowLine({ now }: { readonly now: OfferOptionDto }): ReactNode {
  const { i18n } = useLingui();
  return (
    <p className="text-sm text-pretty">
      {i18n._('order-ops.upsell-now')} <Count value={now.quantity} /> {i18n._('order-ops.upsell-pieces')}
      {' · '}
      <Money amount={now.total} />
    </p>
  );
}

function OptionList({ order, scope, offers, onStale }: OptionListProps): ReactNode {
  const { i18n } = useLingui();
  const flow = useUpsellSwitch(order, scope, onStale);
  const canSwitch = canSwitchOf(order);
  // A refresh can drop the option being asked about: its confirmation then stands alone under the list.
  const orphan = flow.step !== null && !offers.options.some((option) => option.quantity === flow.step?.quantity);
  return (
    <div className="grid gap-3" data-testid={ORDER_UPSELL_TEST_ID}>
      <NowLine now={offers.now} />
      <ul aria-label={i18n._('order-ops.upsell-title')} className="grid gap-2">
        {offers.options.map((option) => {
          const asked = flow.step?.quantity === option.quantity ? flow.step : null;
          return (
            <li key={`${option.kind}-${String(option.quantity)}`} className="grid gap-2">
              <OptionRow
                option={option}
                step={asked}
                pending={flow.pending}
                canSwitch={canSwitch && (flow.step === null || asked !== null)}
                onAsk={flow.ask}
                onCancel={flow.cancel}
              />
              {asked !== null && <ConfirmBar step={asked} flow={flow} />}
            </li>
          );
        })}
      </ul>
      {orphan && flow.step !== null && <ConfirmBar step={flow.step} flow={flow} />}
    </div>
  );
}

/**
 * The agent's upsell (D4304): the order now and each quantity or free-delivery option the server priced, with its
 * delta from the stored total. Switch asks first (the option's total), then edits at that total; a changed total
 * shows the fresh one to confirm again. Every price and the reason for no option come from the server.
 */
export function UpsellPanel({
  order,
  scope,
  ready,
}: {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly ready: boolean;
}): ReactNode {
  const options = useOfferOptions(scope, order.id, ready);
  if (!ready) return <SwitchingNotice />;
  if (options.isError && options.data === undefined) {
    return (
      <CardError
        onRetry={() => {
          void options.refetch();
        }}
      />
    );
  }
  if (options.data === undefined) return <CardSkeleton rows={3} />;
  const { unavailable, options: rows } = options.data;
  if (unavailable !== null) return <CardEmpty messageId={unavailableMessageIdOf(unavailable)} />;
  if (rows.length === 0) return <CardEmpty messageId="order-ops.upsell-no-further-offer" />;
  return (
    <OptionList
      order={order}
      scope={scope}
      offers={options.data}
      onStale={() => {
        void options.refetch();
      }}
    />
  );
}
