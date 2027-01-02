import { LtrRun, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, type Province, type ReturnRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Badge } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { numberOf } from '../model/split';
import { Day, FromPacks, ProductName } from './atoms';

export interface CellProps {
  readonly row: ReturnRow;
}

/** Only the unusual kinds are named: most returns are parcels that were never delivered. */
const KIND_LABEL_IDS: Readonly<Record<ReturnRow['kind'], string | null>> = {
  undelivered: null,
  'after-delivery': 'returns.kind-after-delivery',
  exchange: 'returns.kind-exchange',
  refused: 'returns.kind-refused',
};

export function OrderCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  const kind = KIND_LABEL_IDS[row.kind];
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium">
        <LtrRun>{numberOf(row)}</LtrRun>
      </span>
      {kind !== null && (
        <Badge variant="outline" className="h-auto whitespace-normal text-start">
          {i18n._(kind)}
        </Badge>
      )}
    </div>
  );
}

export function CustomerCell({ row, wilayas }: CellProps & { readonly wilayas: readonly Province[] }): ReactNode {
  const { i18n } = useLingui();
  const wilaya = wilayas.find(({ code }) => code === row.wilayaCode);
  const wilayaName = i18n.locale.startsWith('ar') ? wilaya?.arabicName : wilaya?.name;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="font-medium [overflow-wrap:anywhere]">
        <bdi>{row.customerName}</bdi>
      </span>
      <a
        href={`tel:${row.phoneE164}`}
        className="-my-2.5 inline-flex min-h-11 items-center text-sm underline-offset-2 hover:underline"
      >
        <LtrRun>{row.phoneE164}</LtrRun>
      </a>
      <span className="text-muted-foreground text-xs">{wilayaName ?? row.wilayaCode}</span>
    </div>
  );
}

/** A name is a flex item of its own, so a wrapping Arabic one stays one right-to-left block (issue 708). */
export function ItemsCell({ row }: CellProps): ReactNode {
  return (
    <ul className="grid gap-1">
      {row.items.map(({ variantId, label, packs, quantity }) => (
        <li key={variantId} className="flex items-baseline gap-1">
          <span className="shrink-0 whitespace-nowrap">
            <LtrRun>{`${String(quantity)} ×`}</LtrRun>
          </span>{' '}
          <div className="min-w-0">
            <ProductName label={label} />
            <FromPacks packs={packs} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ShipmentCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  if (row.carrier === null && row.trackingNumber === null) {
    return <span className="text-muted-foreground">{i18n._('returns.no-parcel')}</span>;
  }
  return (
    <div className="grid justify-items-start gap-1">
      {row.carrier !== null && <bdi className="[overflow-wrap:anywhere]">{row.carrier.name}</bdi>}
      {row.trackingNumber !== null && (
        <span className="[overflow-wrap:anywhere]">
          <LtrRun>{row.trackingNumber}</LtrRun>
        </span>
      )}
    </div>
  );
}

export function DateCell({ row }: CellProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="grid justify-items-start gap-1">
      <Day iso={row.openedAt} />
      {row.processedAt !== null && (
        <span className="text-muted-foreground text-xs">
          {i18n._('returns.processed-on')} <Day iso={row.processedAt} />
        </span>
      )}
    </div>
  );
}

export interface ActionProps extends CellProps {
  readonly canProcess: boolean;
  /** Processed since the row was read. */
  readonly isDone?: boolean;
  readonly onOpen: (id: string) => void;
}

/** The one action of a row: process it, or look at it. */
export function ActionCell({ row, canProcess, isDone = false, onOpen }: ActionProps): ReactNode {
  const { i18n } = useLingui();
  const done = isDone || row.processedAt !== null;
  const words = done
    ? { label: 'returns.see-result', name: 'returns.see-result-of' }
    : canProcess
      ? { label: 'returns.process', name: 'returns.process-of' }
      : { label: 'returns.view', name: 'returns.view-of' };
  return (
    <TapButton
      variant={!done && canProcess ? 'default' : 'outline'}
      aria-label={i18n._(words.name, { number: isolateLtr(numberOf(row)) })}
      onClick={() => {
        onOpen(row.id);
      }}
    >
      {i18n._(words.label)}
    </TapButton>
  );
}
