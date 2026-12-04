import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { HeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useLocalFormat,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ReasonChips } from './reason-chips';

/** What the rows need besides the holds: store names (when several stores show) and the actions, if allowed. */
export interface HeldRowsProps {
  readonly orders: readonly HeldOrderView[];
  /** Set when the rows span several stores, so each names its store. */
  readonly storeNames: ReadonlyMap<string, string> | null;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly onRelease: (order: HeldOrderView) => void;
  readonly onDiscard: (order: HeldOrderView) => void;
}

type RowProps = Omit<HeldRowsProps, 'orders'> & { readonly order: HeldOrderView };

/** The buyer as served (phone masked unless the caller may see it) and, across stores, the store. */
function Buyer({ order, storeNames }: Pick<RowProps, 'order' | 'storeNames'>): ReactNode {
  const store = storeNames?.get(order.storeId);
  return (
    <div className="grid gap-0.5">
      <span className="font-medium [overflow-wrap:anywhere]">{order.customer.name}</span>
      <span className="text-muted-foreground text-xs">
        <LtrRun>{order.customer.phone}</LtrRun>
      </span>
      {store !== undefined && <span className="text-muted-foreground text-xs">{store}</span>}
    </div>
  );
}

/** Where and when: the wilaya and when it was held. */
function WhereWhen({ order }: { readonly order: HeldOrderView }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  // shortcut: the wilaya shows as its code, the held view carries no names; join geo names when buyers ask.
  return (
    <div className="text-muted-foreground grid gap-0.5 text-xs">
      <span>{i18n._('spam.wilaya', { code: order.customer.provinceCode })}</span>
      <time dateTime={order.createdAt}>{formatDate(order.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</time>
    </div>
  );
}

/** Not spam (places the order) and Discard; both are frequent, so both stay on the row. */
function Actions({ order, busy, onRelease, onDiscard }: RowProps): ReactNode {
  const { i18n } = useLingui();
  const name = order.customer.name;
  return (
    <div className="flex flex-wrap gap-2 md:justify-end">
      <Button
        size="sm"
        disabled={busy}
        aria-label={i18n._('spam.action-release-of', { name })}
        onClick={() => {
          onRelease(order);
        }}
      >
        {i18n._('spam.action-release')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        aria-label={i18n._('spam.action-discard-of', { name })}
        onClick={() => {
          onDiscard(order);
        }}
      >
        {i18n._('spam.action-discard')}
      </Button>
    </div>
  );
}

function HeldRow(props: RowProps): ReactNode {
  return (
    <TableRow data-hold-id={props.order.id}>
      <TableCell className="whitespace-normal">
        <Buyer order={props.order} storeNames={props.storeNames} />
      </TableCell>
      <TableCell className="whitespace-normal">
        <ReasonChips reasons={props.order.reasons} />
      </TableCell>
      <TableCell>
        <WhereWhen order={props.order} />
      </TableCell>
      {props.canManage && (
        <TableCell>
          <Actions {...props} />
        </TableCell>
      )}
    </TableRow>
  );
}

/** From `md`: one row per hold, buyer, why held, where and when, actions. */
function HeldTable({ orders, ...props }: HeldRowsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="hidden md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="text-start">{i18n._('spam.column-buyer')}</TableHead>
            <TableHead className="text-start">{i18n._('spam.column-reasons')}</TableHead>
            <TableHead className="text-start">{i18n._('spam.column-received')}</TableHead>
            {props.canManage && (
              <TableHead className="text-end">
                <span className="sr-only">{i18n._('spam.column-actions')}</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((order) => (
            <HeldRow key={order.id} order={order} {...props} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** On a phone the rows stack into cards (issue 489), so nothing scrolls sideways at 320 px. */
function HeldCards({ orders, ...props }: HeldRowsProps): ReactNode {
  return (
    <ul className="grid gap-3 md:hidden">
      {orders.map((order) => (
        <li key={order.id} data-hold-id={order.id} className="bg-card grid gap-3 rounded-lg border p-3">
          <Buyer order={order} storeNames={props.storeNames} />
          <ReasonChips reasons={order.reasons} />
          <WhereWhen order={order} />
          {props.canManage && <Actions order={order} {...props} />}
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
