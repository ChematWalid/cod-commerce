import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { ROW_CALL_TEST_ID, ROW_CONFIRM_TEST_ID, ROW_MENU_TEST_ID } from '../constants';
import type { OrderActions } from '../hooks/use-order-actions';
import { useOrdersRefresh } from '../hooks/use-orders-refresh';
import type { OrderRowView } from '../model/order-row-view';
import { RESTORE_STATUS, type RowActionPlan, rowActionPlanOf } from '../model/row-actions';
import { type ConfirmCheck, useConfirmCheck } from '../hooks/use-confirm-check';
import { CancelOrderDialog } from './cancel-order-dialog';
import { ConfirmCheckStatus } from './confirm-check-status';
import { ConfirmWarningDialog } from './confirm-warning-dialog';
import { MergeOrderDialog } from './merge-order-dialog';
import { OrderLabel } from './order-label';
import { ScheduleDialog } from './schedule-dialog';

/** A custom order status the menu can set. */
export interface StatusChoice {
  readonly id: string;
  readonly name: string;
}

interface RowActionsProps {
  readonly scope: StoreScope | null;
  readonly row: OrderRowView;
  readonly held: ReadonlySet<string>;
  readonly statuses: readonly StatusChoice[];
  readonly actions: OrderActions;
}

type OpenDialog = 'cancel' | 'schedule' | 'merge';

interface MenuProps extends RowActionsProps {
  readonly plan: RowActionPlan;
  readonly onOpen: (dialog: OpenDialog) => void;
}

/** The business's custom order statuses an order can be set to, under their heading. */
function StatusItems({ row, statuses, actions }: Pick<MenuProps, 'row' | 'statuses' | 'actions'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuLabel>{i18n._('order-ops.row-set-status')}</DropdownMenuLabel>
      {statuses.map((status) => (
        <DropdownMenuItem
          key={status.id}
          onClick={() => {
            void actions.perform(row, { kind: 'status', status: status.name });
          }}
        >
          <bdi>{status.name}</bdi>
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  );
}

/** The items that end the menu: Merge, then Cancel apart. */
function EndItems({ plan, onOpen }: Pick<MenuProps, 'plan' | 'onOpen'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {plan.merge && (
        <DropdownMenuItem
          onClick={() => {
            onOpen('merge');
          }}
        >
          {i18n._('order-ops.row-merge')}
        </DropdownMenuItem>
      )}
      {plan.cancel && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => {
              onOpen('cancel');
            }}
          >
            {i18n._('order-ops.row-cancel')}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

/** The menu's items: Schedule, Restore, the custom statuses to set, Merge, and Cancel last, apart. */
function MenuItems({ row, plan, statuses, actions, onOpen }: MenuProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      {plan.schedule && (
        <DropdownMenuItem
          onClick={() => {
            onOpen('schedule');
          }}
        >
          {i18n._('order-ops.row-schedule')}
        </DropdownMenuItem>
      )}
      {plan.restore && (
        <DropdownMenuItem
          onClick={() => {
            void actions.perform(row, { kind: 'status', status: RESTORE_STATUS });
          }}
        >
          {i18n._('order-ops.row-restore')}
        </DropdownMenuItem>
      )}
      {plan.setStatus && statuses.length > 0 && <StatusItems row={row} statuses={statuses} actions={actions} />}
      <EndItems plan={plan} onOpen={onOpen} />
    </>
  );
}

/** The "more" menu of a row, opened by a ⋮ button named after the order. */
function RowMenu(props: MenuProps): ReactNode {
  const { i18n } = useLingui();
  const { row } = props;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            size="icon"
            variant="ghost"
            data-testid={ROW_MENU_TEST_ID}
            aria-label={i18n._('order-ops.more-actions-of', { name: row.number ?? row.customerName })}
          />
        }
      >
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <MenuItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The row's own dialogs, mounted only while one is open. */
function RowDialogs({
  scope,
  row,
  actions,
  open,
  onClose,
}: RowActionsProps & {
  readonly open: OpenDialog | null;
  readonly onClose: () => void;
}): ReactNode {
  const refresh = useOrdersRefresh();
  if (open === 'cancel') {
    return (
      <CancelOrderDialog
        scope={scope}
        row={row}
        onCancel={(cancel) => actions.perform(row, { kind: 'cancel', ...cancel })}
        onParcelAnswered={refresh}
        onClose={onClose}
      />
    );
  }
  if (open === 'schedule') {
    return (
      <ScheduleDialog
        row={row}
        onSchedule={(scheduleDate) => actions.perform(row, { kind: 'schedule', scheduleDate })}
        onClose={onClose}
      />
    );
  }
  if (open === 'merge') {
    return <MergeOrderDialog row={row} onMerge={() => actions.perform(row, { kind: 'merge' })} onClose={onClose} />;
  }
  return null;
}

interface PrimaryActionsProps {
  readonly row: OrderRowView;
  readonly plan: RowActionPlan;
  readonly busy: boolean;
  readonly check: ConfirmCheck;
}

function ConfirmButton({ row, busy, check }: Omit<PrimaryActionsProps, 'plan'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <Button
        size="sm"
        data-testid={ROW_CONFIRM_TEST_ID}
        disabled={busy}
        aria-busy={busy || check.checking}
        onClick={check.start}
      >
        {i18n._('order-ops.row-confirm')}
      </Button>
      <ConfirmWarningDialog check={check} label={<OrderLabel row={row} />} />
    </>
  );
}

/** The primary buttons: Call is a link to the buyer's number, Confirm asks first when a check warns, and waits while its own action is under way. */
function PrimaryActions({ row, plan, busy, check }: PrimaryActionsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        nativeButton={false}
        data-testid={ROW_CALL_TEST_ID}
        aria-label={i18n._('order-ops.row-call-of', { name: row.customerName })}
        render={<a href={row.telHref} />}
      >
        {i18n._('order-ops.row-call')}
      </Button>
      {plan.confirm && <ConfirmButton row={row} busy={busy} check={check} />}
    </>
  );
}

/**
 * What an agent does to an order from its row: Call (the buyer's number) and Confirm stay in view, the rarer moves
 * are in the menu. Each shows only when the order's state and the caller's permissions allow it; the server decides.
 * Edit and Duplicate join the menu with the order's detail page (P4.S3).
 */
export function RowActions(props: RowActionsProps): ReactNode {
  const [open, setOpen] = useState<OpenDialog | null>(null);
  const { scope, row, actions } = props;
  const check = useConfirmCheck({
    scope,
    orderId: row.id,
    orderNumber: row.number,
    confirm: (hasSeenWarnings) => actions.perform(row, { kind: 'confirm', hasSeenWarnings }),
  });
  const plan = rowActionPlanOf(row.state, props.held, row.isDuplicate);
  const hasMenu =
    plan.schedule || plan.cancel || plan.restore || plan.merge || (plan.setStatus && props.statuses.length > 0);
  return (
    <div className="grid justify-items-end">
      <div className="flex items-center justify-end gap-2">
        <PrimaryActions row={row} plan={plan} busy={actions.busyId === row.id} check={check} />
        {hasMenu && <RowMenu {...props} plan={plan} onOpen={setOpen} />}
      </div>
      <ConfirmCheckStatus checking={check.checking} />
      <RowDialogs
        {...props}
        open={open}
        onClose={() => {
          setOpen(null);
        }}
      />
    </div>
  );
}
