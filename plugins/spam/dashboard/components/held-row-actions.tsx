import type { HeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { HeldActions } from '../hooks/use-held-actions';

interface RowActionsProps {
  readonly order: HeldOrderView;
  readonly busy: boolean;
  readonly actions: Pick<HeldActions, 'release' | 'discard' | 'setBlocking' | 'canBlock'>;
}

/** The rare actions: Discard, and Discard and block device when the hold knows its device and the caller may block. */
function MoreMenu({ order, busy, actions }: RowActionsProps): ReactNode {
  const { i18n } = useLingui();
  const name = order.customer.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="icon" variant="ghost" disabled={busy} aria-label={i18n._('spam.row-actions-of', { name })} />
        }
      >
        ⋮
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          variant="destructive"
          aria-label={i18n._('spam.action-discard-of', { name })}
          onClick={() => {
            actions.discard(order);
          }}
        >
          {i18n._('spam.action-discard')}
        </DropdownMenuItem>
        {order.device !== null && actions.canBlock && (
          <DropdownMenuItem
            variant="destructive"
            aria-label={i18n._('spam.action-block-device-of', { name })}
            onClick={() => {
              if (order.device !== null) actions.setBlocking({ deviceKeys: [order.device.key], ticked: false });
            }}
          >
            {i18n._('spam.action-block-selected')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The frequent action, Not spam (places the order), stays on the row; the rest is in the menu. */
export function HeldRowActions(props: RowActionsProps): ReactNode {
  const { i18n } = useLingui();
  const { order, busy, actions } = props;
  return (
    <div className="flex items-center gap-1 md:justify-end">
      <Button
        size="sm"
        disabled={busy}
        aria-label={i18n._('spam.action-release-of', { name: order.customer.name })}
        onClick={() => {
          actions.release(order);
        }}
      >
        {i18n._('spam.action-release')}
      </Button>
      <MoreMenu {...props} />
    </div>
  );
}
