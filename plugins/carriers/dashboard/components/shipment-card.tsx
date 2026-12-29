import { LtrRun, type ShipmentCardProps } from '@cod/plugin-merchant-shell/shell-api';
import {
  type DispatchAgentView,
  isolateName,
  ORDER_CARRIER_ROUTE,
  type OrderParcelView,
  type ParcelState,
} from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Alert, AlertDescription, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useEffect, useRef } from 'react';
import { SHIPMENT_TEST_ID } from '../constants';
import { useDispatchAgents, useOrderParcel } from '../dispatch-queries';
import { needsRecall, parcelSettled } from '../model/dispatch';
import { REASON_MESSAGE_IDS, STATE_MESSAGE_IDS, TRACKING_MESSAGE_IDS } from '../model/dispatch-messages';
import { useCarrierWrite } from '../queries';
import { CarrierName } from './carrier-name';
import { AgentSelect } from './dispatch-choices';
import { LoadError, LoadingRows } from './states';

const NO_AGENT = 'none';

type Parcel = NonNullable<OrderParcelView['parcel']>;

function CarrierChoice({
  scope,
  orderId,
  carrierAccountId,
  agents,
  onChanged,
}: Omit<ShipmentCardProps, 'canChoose' | 'cancelled'> & { readonly agents: readonly DispatchAgentView[] }): ReactNode {
  const { i18n } = useLingui();
  const write = useCarrierWrite(scope);
  const label = i18n._('carriers.shipment-carrier');
  return (
    <div className="grid gap-1.5">
      <p className="text-muted-foreground text-xs">{label}</p>
      <AgentSelect
        label={label}
        emptyLabel={label}
        none={{ value: NO_AGENT, label: i18n._('carriers.shipment-no-carrier') }}
        agents={agents}
        value={agents.find(({ id }) => id === carrierAccountId)?.id ?? NO_AGENT}
        disabled={write.isPending}
        onChange={(agentId) => {
          const path = ORDER_CARRIER_ROUTE.replace(':id', orderId);
          const body = { agentId: agentId === NO_AGENT ? null : agentId };
          const done = { id: 'carriers.toast-order-carrier' };
          write.mutate({ path, method: 'PATCH', body, done }, { onSettled: onChanged });
        }}
      />
    </div>
  );
}

function Fact({ labelId, children }: { readonly labelId: string; readonly children: ReactNode }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground text-xs">{i18n._(labelId)}</dt>
      <dd className="text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function ParcelFacts({ parcel }: { readonly parcel: Parcel }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const when = (iso: string) => formatDate(iso, { dateStyle: 'medium', timeStyle: 'short' });
  const opening = parcel.openingAllowed ? 'carriers.shipment-opening-allowed' : 'carriers.shipment-opening-refused';
  return (
    <dl className="grid gap-3">
      <Fact labelId="carriers.shipment-agent">
        <CarrierName>{parcel.agent.name}</CarrierName>
      </Fact>
      <Fact labelId="carriers.shipment-state">{i18n._(STATE_MESSAGE_IDS[parcel.state])}</Fact>
      {parcel.state === 'failed' && parcel.reason !== null && (
        <Fact labelId="carriers.shipment-reason">{i18n._(REASON_MESSAGE_IDS[parcel.reason])}</Fact>
      )}
      {parcel.trackingNumber !== null && (
        <Fact labelId="carriers.shipment-tracking-number">
          <LtrRun>{parcel.trackingNumber}</LtrRun>
        </Fact>
      )}
      {parcel.trackingStatus !== null && (
        <Fact labelId="carriers.shipment-tracking-status">{i18n._(TRACKING_MESSAGE_IDS[parcel.trackingStatus])}</Fact>
      )}
      <Fact labelId="carriers.shipment-opening">{i18n._(opening)}</Fact>
      <Fact labelId="carriers.shipment-asked">{when(parcel.createdAt)}</Fact>
      {parcel.dispatchedAt !== null && (
        <Fact labelId="carriers.shipment-dispatched-at">{when(parcel.dispatchedAt)}</Fact>
      )}
    </dl>
  );
}

/** Has the page read the order again once its parcel stops being on its way: the dialog may be closed by then. */
function useSettledParcel(parcel: ReturnType<typeof useOrderParcel>['data'], onSettled: () => void): void {
  const state = parcel === undefined ? undefined : (parcel.parcel?.state ?? null);
  const before = useRef<ParcelState | null | undefined>(undefined);
  useEffect(() => {
    if (state === undefined) return;
    if (parcelSettled(before.current, state)) onSettled();
    before.current = state;
  }, [state, onSettled]);
}

/** What the member must act on: a parcel to call back, or an order that did not follow its parcel. */
function ParcelAlerts({
  cancelled,
  parcel,
}: {
  readonly cancelled: boolean;
  readonly parcel: Parcel | null;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {needsRecall(cancelled, parcel) && (
        <Alert variant="destructive">
          <AlertDescription>{i18n._('carriers.shipment-cancelled-recall')}</AlertDescription>
        </Alert>
      )}
      {parcel !== null && parcel.rerouted !== null && (
        <Alert>
          <AlertDescription>
            {i18n._('carriers.shipment-rerouted', {
              closed: isolateName(parcel.rerouted.closedLocation),
              location: isolateName(parcel.rerouted.location),
            })}
          </AlertDescription>
        </Alert>
      )}
      {parcel?.orderDisagrees === true && (
        <Alert>
          <AlertDescription>{i18n._('carriers.shipment-order-disagrees')}</AlertDescription>
        </Alert>
      )}
    </>
  );
}

/** The order's carrier, while it can still change, and what became of its newest parcel. */
export function ShipmentCard(props: ShipmentCardProps): ReactNode {
  const { i18n } = useLingui();
  const parcel = useOrderParcel(props.scope, props.orderId);
  const agents = useDispatchAgents(props.scope);
  useSettledParcel(parcel.data, props.onChanged);
  if (parcel.isError) return <LoadError error={parcel.error} onRetry={() => void parcel.refetch()} />;
  if (agents.isError) return <LoadError error={agents.error} onRetry={() => void agents.refetch()} />;
  if (parcel.data === undefined || agents.data === undefined) return <LoadingRows />;
  const current = parcel.data.parcel;
  const live = current !== null && current.state !== 'failed';
  return (
    <div data-testid={SHIPMENT_TEST_ID} className="grid gap-4" aria-live="polite">
      <ParcelAlerts cancelled={props.cancelled} parcel={current} />
      {props.canChoose && !live && <CarrierChoice {...props} agents={agents.data} />}
      {current === null ? (
        <p className="text-muted-foreground text-sm">{i18n._('carriers.shipment-none')}</p>
      ) : (
        <ParcelFacts parcel={current} />
      )}
    </div>
  );
}
