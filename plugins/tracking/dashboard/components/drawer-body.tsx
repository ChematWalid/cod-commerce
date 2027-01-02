import { AddressText, Fact, LtrRun, ParcelCheckNoticeSlot } from '@cod/plugin-merchant-shell/shell-api';
import { COD_ORDER_ROUTES, type TrackingDetail } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { PlaceName } from '../hooks/use-place-names';
import { durationOf, stepsOf } from '../model/parcel-view';
import { DELIVERY_TYPE_LABEL_IDS, DOT_CLASSES } from '../model/statuses';
import { StatusBadge, When } from './atoms';
import { CorrectionList, EndNotice, GoneNotice, RepeatedEndNotice } from './end-story';
import { ProductsCell, ShipmentCell, StatusCell, TotalCell } from './parcel-cells';

const DURATION_IDS = {
  days: 'tracking.duration-days',
  hours: 'tracking.duration-hours',
  minutes: 'tracking.duration-minutes',
} as const;

const SOURCE_IDS = {
  carrier: 'tracking.source-carrier',
  staff: 'tracking.source-staff',
} as const;

/** Where the parcel is on its way; the step it is on is announced as current. */
function Stepper({ detail }: { readonly detail: TrackingDetail }): ReactNode {
  const { i18n } = useLingui();
  const steps = stepsOf(detail);
  if (steps.length === 0) return null;
  return (
    <ol aria-label={i18n._('tracking.progress')} className="grid grid-cols-4 gap-1">
      {steps.map(({ labelId, tone, isCurrent, isSkipped }) => (
        <li key={labelId} aria-current={isCurrent ? 'step' : undefined} className="grid content-start gap-1">
          <span aria-hidden="true" className={`h-1 rounded-full ${tone === null ? 'bg-muted' : DOT_CLASSES[tone]}`} />
          <span className={`text-xs ${isCurrent ? 'font-medium' : 'text-muted-foreground'}`}>
            {i18n._(labelId)}
            {isSkipped && <span className="sr-only"> {i18n._('tracking.step-skipped')}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Overview({ detail, place }: { readonly detail: TrackingDetail; readonly place: PlaceName }): ReactNode {
  const { i18n } = useLingui();
  const typeId = DELIVERY_TYPE_LABEL_IDS[detail.deliveryType];
  return (
    <dl className="grid grid-cols-2 gap-3">
      <Fact labelId="tracking.col-status">
        <StatusCell row={detail} />
      </Fact>
      <Fact labelId="tracking.col-shipment">
        <ShipmentCell row={detail} />
      </Fact>
      <Fact labelId="tracking.col-customer">
        <bdi>{detail.customerName}</bdi>
        <a href={`tel:${detail.phoneE164}`} className="flex min-h-11 items-center underline-offset-2 hover:underline">
          <LtrRun>{detail.phoneE164}</LtrRun>
        </a>
      </Fact>
      <Fact labelId="tracking.address">
        {typeId === undefined ? detail.deliveryType : i18n._(typeId)}
        <span className="block">{place(detail.wilayaCode, detail.communeOns)}</span>
        {detail.address !== null && (
          <span className="block">
            <AddressText>{detail.address}</AddressText>
          </span>
        )}
      </Fact>
      <Fact labelId="tracking.col-products">
        <ProductsCell row={detail} />
      </Fact>
      <Fact labelId="tracking.col-total">
        <TotalCell row={detail} />
      </Fact>
      {detail.buyerNote !== null && (
        <Fact labelId="tracking.buyer-note">
          <bdi>{detail.buyerNote}</bdi>
        </Fact>
      )}
    </dl>
  );
}

function StageLength({ seconds }: { readonly seconds: number }): ReactNode {
  const { i18n } = useLingui();
  const { unit, ...values } = durationOf(seconds);
  return <span>{i18n._(DURATION_IDS[unit], values)}</span>;
}

function History({ detail }: { readonly detail: TrackingDetail }): ReactNode {
  const { i18n } = useLingui();
  if (detail.history.length === 0)
    return <p className="text-muted-foreground text-sm">{i18n._('tracking.no-history')}</p>;
  return (
    <div className="grid gap-3">
      <CorrectionList corrections={detail.corrections} />
      <ol className="grid gap-3">
        {detail.history.map((entry, index) => (
          <li key={index} className="grid justify-items-start gap-1 border-b pb-3 text-sm last:border-b-0">
            {entry.status === null ? <bdi>{entry.rawStatus}</bdi> : <StatusBadge status={entry.status} />}
            <span className="text-muted-foreground flex flex-wrap gap-2 text-xs">
              <When iso={entry.occurredAt} />
              <Badge variant="outline">{i18n._(SOURCE_IDS[entry.source])}</Badge>
              {entry.seconds !== null && <StageLength seconds={entry.seconds} />}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Notes({ detail }: { readonly detail: TrackingDetail }): ReactNode {
  const { i18n } = useLingui();
  if (detail.notes.length === 0) return <p className="text-muted-foreground text-sm">{i18n._('tracking.no-notes')}</p>;
  return (
    <ul className="grid gap-3">
      {detail.notes.map((note, index) => (
        <li key={index} className="grid justify-items-start gap-1 border-b pb-3 text-sm last:border-b-0">
          <bdi className="[overflow-wrap:anywhere]">{note.text}</bdi>
          <span className="text-muted-foreground text-xs">
            <When iso={note.occurredAt} />
          </span>
          {note.driverPhone !== null && (
            <a href={`tel:${note.driverPhone}`} className="inline-flex min-h-11 items-center underline">
              <LtrRun>{note.driverPhone}</LtrRun>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

const TABS = [
  { id: 'overview', labelId: 'tracking.tab-overview', Panel: Overview },
  { id: 'history', labelId: 'tracking.tab-history', Panel: History },
  { id: 'notes', labelId: 'tracking.tab-notes', Panel: Notes },
] as const;

export function DrawerBody({
  detail,
  place,
}: {
  readonly detail: TrackingDetail;
  readonly place: PlaceName;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid gap-4">
      <ParcelCheckNoticeSlot check={detail.check} />
      <Stepper detail={detail} />
      <EndNotice detail={detail} />
      <RepeatedEndNotice detail={detail} />
      <GoneNotice detail={detail} />
      <Link
        to={COD_ORDER_ROUTES.detail}
        params={{ orderId: detail.id }}
        className="inline-flex min-h-11 items-center justify-self-start text-sm underline"
      >
        {i18n._('tracking.open-order')}
      </Link>
      <Tabs defaultValue="overview">
        <TabsList aria-label={i18n._('tracking.parcel-tabs')}>
          {TABS.map(({ id, labelId }) => (
            <TabsTrigger key={id} value={id} className="min-h-11">
              {i18n._(labelId)}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ id, Panel }) => (
          <TabsContent key={id} value={id} className="pt-3">
            <Panel detail={detail} place={place} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
