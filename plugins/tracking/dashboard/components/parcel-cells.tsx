import { CopyIcon, LtrRun, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { formatDzdAmount, isolateName, type TrackingRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge, Button, toast } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { PlaceName } from '../hooks/use-place-names';
import { cashLabelIdOf, goneSince } from '../model/parcel-view';
import { payoutLabelIdOf } from '../model/payout';
import { StatusBadge, When } from './atoms';

export interface CellProps {
  readonly row: TrackingRow;
}

export const numberOf = (row: TrackingRow): string => row.orderNumber ?? row.id;

/** The order's number, which opens its parcel. */
export function OrderCell({ row, onOpen }: CellProps & { readonly onOpen: (id: string) => void }): ReactNode {
  const { i18n } = useLingui();
  return (
    <TapButton
      variant="link"
      className="h-auto justify-start p-0 font-medium"
      aria-label={i18n._('tracking.open-parcel', { number: numberOf(row) })}
      onClick={() => {
        onOpen(row.id);
      }}
    >
      <LtrRun>{numberOf(row)}</LtrRun>
    </TapButton>
  );
}

/** A name is a flex item of its own, so a wrapping Arabic one stays one right-to-left block (issue 708). */
export function ProductsCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="grid gap-1">
      {row.products.map(({ label, quantity }, index) => (
        <li key={index} className="flex items-baseline gap-1 [overflow-wrap:anywhere]">
          <span className="shrink-0 whitespace-nowrap">
            <LtrRun>{`${String(quantity)} ×`}</LtrRun>
          </span>{' '}
          <bdi>{label ?? i18n._('tracking.item-unnamed')}</bdi>
        </li>
      ))}
    </ul>
  );
}

export function CustomerCell({ row, place }: CellProps & { readonly place: PlaceName }): ReactNode {
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium [overflow-wrap:anywhere]">
        <bdi>{row.customerName}</bdi>
      </span>
      <a
        href={`tel:${row.phoneE164}`}
        className="inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline"
      >
        <LtrRun>{row.phoneE164}</LtrRun>
      </a>
      <span className="text-muted-foreground text-xs [overflow-wrap:anywhere]">
        {place(row.wilayaCode, row.communeOns)}
      </span>
    </div>
  );
}

/** A 24 px icon with a 44 px hit area, so the row is no taller for it. */
const COPY_BUTTON = 'relative size-6 shrink-0 after:absolute after:-inset-2.5';

/** Who carries it, and its tracking number with a copy button. */
export function ShipmentCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const number = row.trackingNumber;
  const copy = (text: string): void => {
    navigator.clipboard.writeText(text).then(
      () => toast.success(i18n._('tracking.copied')),
      () => toast.error(i18n._('tracking.copy-failed')),
    );
  };
  return (
    <div className="grid justify-items-start gap-1">
      {row.carrier !== null && <bdi className="[overflow-wrap:anywhere]">{row.carrier.name}</bdi>}
      {number !== null && (
        <span className="flex items-center gap-2">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <LtrRun>{number}</LtrRun>
          </span>
          <Button
            variant="ghost"
            size="icon"
            className={COPY_BUTTON}
            aria-label={i18n._('tracking.copy-number', { number })}
            onClick={() => {
              copy(number);
            }}
          >
            <CopyIcon aria-hidden className="size-4" />
          </Button>
        </span>
      )}
      {row.dispatchedAt !== null && (
        <span className="text-muted-foreground text-xs">
          <When iso={row.dispatchedAt} />
        </span>
      )}
    </div>
  );
}

/** That the carrier no longer has the parcel, and since when; nothing while it does. */
function GoneMark({ since }: { readonly since: string | null }): ReactNode {
  const { i18n } = useLingui();
  if (since === null) return null;
  return (
    <>
      <Badge variant="destructive" className="h-auto whitespace-normal text-start">
        {i18n._('tracking.gone')}
      </Badge>
      <span className="text-muted-foreground text-xs">
        <When iso={since} />
      </span>
    </>
  );
}

/** The status, with only what is unusual under it: late, gone, the carrier's own words, labels and courier notes. */
export function StatusCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const payoutLabelId = payoutLabelIdOf(row);
  return (
    <div className="grid justify-items-start gap-1">
      {row.trackingStatus !== null && <StatusBadge status={row.trackingStatus} />}
      {row.late && <Badge variant="destructive">{i18n._('tracking.late')}</Badge>}
      <GoneMark since={goneSince(row)} />
      {row.rawTrackingStatus !== null && (
        <bdi className="text-muted-foreground text-xs [overflow-wrap:anywhere]">{row.rawTrackingStatus}</bdi>
      )}
      {row.saysPartlyAccepted && (
        <Badge variant="outline" className="h-auto whitespace-normal text-start">
          {i18n._('tracking.says-partly-accepted')}
        </Badge>
      )}
      {row.isPartlyAccepted && <Badge variant="outline">{i18n._('tracking.partly-accepted')}</Badge>}
      {row.labelStatus !== null && (
        <Badge variant="outline" className="whitespace-normal">
          <bdi>{row.labelStatus.name}</bdi>
        </Badge>
      )}
      {row.hasCourierNotes && <span className="text-xs">{i18n._('tracking.has-notes')}</span>}
      {payoutLabelId !== null && <span className="text-muted-foreground text-xs">{i18n._(payoutLabelId)}</span>}
    </div>
  );
}

export function TotalCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const cashLabelId = cashLabelIdOf(row);
  return (
    <span className="grid gap-1">
      <bdi className="tabular-nums">{formatDzdAmount(row.orderTotal, i18n.locale)}</bdi>
      {cashLabelId !== null && (
        <span className="text-muted-foreground text-xs">
          {i18n._(cashLabelId, { amount: isolateName(formatDzdAmount(row.total, i18n.locale)) })}
        </span>
      )}
    </span>
  );
}
