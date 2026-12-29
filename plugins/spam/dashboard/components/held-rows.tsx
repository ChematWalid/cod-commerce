import type { HeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Checkbox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { CHECKBOX_TARGET } from '../constants';
import type { HeldActions } from '../hooks/use-held-actions';
import { type SelectionState, selectionStateOf } from '../model/held-selection';
import { Buyer, HeldGoodsList, OrderCell, WhereWhen } from './held-cells';
import { HeldRowActions } from './held-row-actions';
import { ReasonChips } from './reason-chips';

/** The rows' ticks: which are ticked and how to change them (managers only; the review actions need the manage key). */
export interface HeldTicks {
  readonly ticked: ReadonlySet<string>;
  readonly onTick: (id: string, on: boolean) => void;
  readonly onTickAll: (on: boolean) => void;
}

/** What the rows need besides the holds: store names (when several stores show), the actions if allowed, the ticks. */
export interface HeldRowsProps extends HeldTicks {
  readonly orders: readonly HeldOrderView[];
  /** Set when the rows span several stores, so each names its store. */
  readonly storeNames: ReadonlyMap<string, string> | null;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly actions: HeldActions;
}

type RowProps = Omit<HeldRowsProps, 'orders' | 'onTickAll'> & { readonly order: HeldOrderView };

function TickBox({ order, ticked, onTick }: Pick<RowProps, 'order' | 'ticked' | 'onTick'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <Checkbox
      className={CHECKBOX_TARGET}
      aria-label={i18n._('spam.select-order', { name: order.customer.name })}
      checked={ticked.has(order.id)}
      onCheckedChange={(on) => {
        onTick(order.id, on);
      }}
    />
  );
}

function HeldRow(props: RowProps): ReactNode {
  const { order } = props;
  return (
    <TableRow data-hold-id={order.id} data-state={props.ticked.has(order.id) ? 'selected' : undefined}>
      {props.canManage && (
        <TableCell className="w-10 ps-3">
          <TickBox {...props} />
        </TableCell>
      )}
      <TableHead scope="row" className="text-foreground h-auto py-2 font-normal whitespace-normal">
        <Buyer order={order} store={props.storeNames?.get(order.storeId)} />
      </TableHead>
      <TableCell className="whitespace-normal">
        <ReasonChips reasons={order.reasons} />
      </TableCell>
      <TableCell className="min-w-48 whitespace-normal">
        <div className="grid gap-2">
          <OrderCell order={order} />
          <HeldGoodsList order={order} />
        </div>
      </TableCell>
      <TableCell>
        <WhereWhen order={order} />
      </TableCell>
      {props.canManage && (
        <TableCell>
          <HeldRowActions order={order} busy={props.busy} actions={props.actions} />
        </TableCell>
      )}
    </TableRow>
  );
}

const checkedStateOf = (state: SelectionState): { checked: boolean; indeterminate: boolean } => ({
  checked: state === 'all',
  indeterminate: state === 'some',
});

/** The header's tick: every shown order on (up to the bulk cap), or all off once any is ticked. */
function TickAllHead({ orders, ticked, onTickAll }: Pick<HeldRowsProps, 'orders' | 'ticked' | 'onTickAll'>) {
  const { i18n } = useLingui();
  const state = selectionStateOf(orders, ticked);
  return (
    <TableHead className="w-10 ps-3">
      <Checkbox
        className={CHECKBOX_TARGET}
        aria-label={i18n._('spam.select-all')}
        {...checkedStateOf(state)}
        onCheckedChange={() => {
          onTickAll(state === 'none');
        }}
      />
    </TableHead>
  );
}

/** From `md`: one row per hold, newest first; the buyer is the row header. */
function HeldTable(props: HeldRowsProps): ReactNode {
  const { i18n } = useLingui();
  const { orders, ...rest } = props;
  return (
    <div className="hidden md:block">
      <Table aria-label={i18n._('spam.table-name')}>
        <TableHeader>
          <TableRow>
            {props.canManage && <TickAllHead {...props} />}
            <TableHead className="text-start">{i18n._('spam.column-buyer')}</TableHead>
            <TableHead className="text-start">{i18n._('spam.column-reasons')}</TableHead>
            <TableHead className="text-start">{i18n._('spam.column-order')}</TableHead>
            <TableHead className="text-start">
              {i18n._('spam.column-received')}
              <span className="text-muted-foreground block text-xs font-normal">{i18n._('spam.sorted-newest')}</span>
            </TableHead>
            {props.canManage && (
              <TableHead className="text-end">
                <span className="sr-only">{i18n._('spam.column-actions')}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <HeldRow key={order.id} order={order} {...rest} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** On a phone the rows stack into cards (issue 489): the buyer on top with the menu, then the facts, then the action. */
function HeldCards({ orders, ...props }: HeldRowsProps): ReactNode {
  return (
    <ul className="grid gap-3 md:hidden">
      {orders.map((order) => (
        <li key={order.id} data-hold-id={order.id} className="bg-card grid gap-3 rounded-lg border p-3">
          <div className="flex items-start gap-3">
            {props.canManage && <TickBox order={order} ticked={props.ticked} onTick={props.onTick} />}
            <div className="min-w-0 flex-1">
              <Buyer order={order} store={props.storeNames?.get(order.storeId)} />
            </div>
            <OrderCell order={order} />
          </div>
          <ReasonChips reasons={order.reasons} />
          <HeldGoodsList order={order} />
          <WhereWhen order={order} />
          {props.canManage && <HeldRowActions order={order} busy={props.busy} actions={props.actions} />}
        </li>
      ))}
    </ul>
  );
}

/** The held submits: a table from `md`, cards below. */
export function HeldRows(props: HeldRowsProps): ReactNode {
  return (
    <>
      <HeldTable {...props} />
      <HeldCards {...props} />
    </>
  );
}
