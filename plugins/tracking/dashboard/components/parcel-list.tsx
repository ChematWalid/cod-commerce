import type { TrackingRow } from '@cod/shared';
import { Fact } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ROW_TEST_ID } from '../constants';
import type { PlaceName } from '../hooks/use-place-names';
import { CustomerCell, numberOf, OrderCell, ProductsCell, ShipmentCell, StatusCell, TotalCell } from './parcel-cells';

export interface ParcelListProps {
  readonly rows: readonly TrackingRow[];
  readonly place: PlaceName;
  readonly ticked: ReadonlySet<string>;
  readonly onTick: (ids: readonly string[], on: boolean) => void;
  readonly onOpen: (id: string) => void;
}

/** A 16 px box with a 44 px hit area. */
const HIT_AREA = 'relative after:absolute after:-inset-3.5';
const CELL = 'whitespace-normal align-top';

const COLUMNS = ['col-order', 'col-customer', 'col-products', 'col-shipment', 'col-status'] as const;

function TickBox({
  row,
  ticked,
  onTick,
}: Pick<ParcelListProps, 'ticked' | 'onTick'> & { row: TrackingRow }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Checkbox
      className={HIT_AREA}
      aria-label={i18n._('tracking.select-order', { number: numberOf(row) })}
      checked={ticked.has(row.id)}
      onCheckedChange={(on) => {
        onTick([row.id], on);
      }}
    />
  );
}

function SelectAll({ rows, ticked, onTick }: Pick<ParcelListProps, 'rows' | 'ticked' | 'onTick'>): ReactNode {
  const { i18n } = useLingui();
  const all = rows.every((row) => ticked.has(row.id));
  return (
    <Checkbox
      className={HIT_AREA}
      aria-label={i18n._('tracking.select-page')}
      checked={all}
      indeterminate={!all && rows.some((row) => ticked.has(row.id))}
      onCheckedChange={(on) => {
        onTick(
          rows.map((row) => row.id),
          on,
        );
      }}
    />
  );
}

function ParcelRow(props: ParcelListProps & { readonly row: TrackingRow }): ReactNode {
  const { row } = props;
  return (
    <TableRow data-testid={ROW_TEST_ID}>
      <TableCell className={CELL}>
        <TickBox {...props} />
      </TableCell>
      <TableCell className={CELL}>
        <OrderCell row={row} onOpen={props.onOpen} />
      </TableCell>
      <TableCell className={CELL}>
        <CustomerCell row={row} place={props.place} />
      </TableCell>
      <TableCell className={CELL}>
        <ProductsCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <ShipmentCell row={row} />
      </TableCell>
      <TableCell className={CELL}>
        <StatusCell row={row} />
      </TableCell>
      <TableCell className={`${CELL} text-end tabular-nums`}>
        <TotalCell row={row} />
      </TableCell>
    </TableRow>
  );
}

function ParcelTable(props: ParcelListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="hidden @4xl:block">
      <Table aria-label={i18n._('tracking.title')}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <SelectAll {...props} />
            </TableHead>
            {COLUMNS.map((column) => (
              <TableHead key={column} className="text-start">
                {i18n._(`tracking.${column}`)}
              </TableHead>
            ))}
            <TableHead className="text-end">{i18n._('tracking.col-total')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.rows.map((row) => (
            <ParcelRow key={row.id} {...props} row={row} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ParcelCards(props: ParcelListProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul aria-label={i18n._('tracking.title')} className="grid gap-3 @4xl:hidden">
      {props.rows.map((row) => (
        <li key={row.id} data-testid={ROW_TEST_ID} className="bg-card grid gap-3 rounded-lg border p-3">
          <div className="flex items-start justify-between gap-3">
            <span className="flex items-center gap-3">
              <TickBox {...props} row={row} />
              <OrderCell row={row} onOpen={props.onOpen} />
            </span>
            <StatusCell row={row} />
          </div>
          <CustomerCell row={row} place={props.place} />
          <dl className="grid grid-cols-2 gap-3">
            <Fact labelId="tracking.col-shipment">
              <ShipmentCell row={row} />
            </Fact>
            <Fact labelId="tracking.col-products">
              <ProductsCell row={row} />
            </Fact>
            <Fact labelId="tracking.col-total">
              <TotalCell row={row} />
            </Fact>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** The parcels as a table where the page is wide enough, else as cards; nothing is dropped from either. */
export function ParcelList(props: ParcelListProps): ReactNode {
  return (
    <>
      <ParcelTable {...props} />
      <ParcelCards {...props} />
    </>
  );
}
