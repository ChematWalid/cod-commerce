import { ASK_KEPT_SEARCH, COD_ORDER_ROUTES, type TrackingDetail } from '@cod/shared';
import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Link } from '@tanstack/react-router';
import { buttonVariants, cn } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { ParcelActions } from '../hooks/use-parcel-actions';
import { askKeptLabelIdOf, correctsEndFirst } from '../model/parcel-view';
import type { PageDialog } from './page-dialogs';
import { numberOf } from './parcel-cells';

const CORRECT_END_ID = 'tracking.correct-end';

interface DrawerActionsProps {
  readonly detail: TrackingDetail;
  readonly actions: ParcelActions;
  readonly onDialog: (dialog: PageDialog) => void;
}

/** The buttons the server's flags allow for this parcel now. */
function buttonsOf({ detail, actions, onDialog }: DrawerActionsProps) {
  const { id } = detail;
  const number = numberOf(detail);
  const numbers = new Map([[id, number]]);
  const open = (dialog: PageDialog) => () => {
    onDialog(dialog);
  };
  const move = (type: 'status' | 'close') => open({ type, id, number });
  const end = (type: 'deliver' | 'return') =>
    open({ type, id, number, unheard: detail.unheard, silentDays: detail.silentDays });
  const ask = (kind: 'validate' | 'refresh') => () => {
    actions.start(kind, numbers);
  };
  return [
    { shown: detail.canValidate, labelId: 'tracking.validate', run: ask('validate') },
    { shown: detail.canUpdateStatus, labelId: 'tracking.update-status', run: move('status') },
    { shown: detail.canDeliver, labelId: 'tracking.mark-delivered', run: end('deliver') },
    { shown: detail.canCloseOrder, labelId: 'tracking.close-order', run: move('close') },
    { shown: detail.canReturn, labelId: 'tracking.mark-returned', run: end('return') },
    { shown: detail.canMarkLost, labelId: 'tracking.mark-lost', run: open({ type: 'end', detail }) },
    {
      shown: detail.end?.correction != null,
      labelId: CORRECT_END_ID,
      run: open({ type: 'end', detail }),
    },
    { shown: detail.canUndispatch, labelId: 'tracking.undispatch', run: open({ type: 'undispatch', numbers }) },
    { shown: detail.canPrint, labelId: 'tracking.print-label', run: open({ type: 'labels', ids: [id] }) },
    { shown: detail.canRefresh, labelId: 'tracking.refresh', run: ask('refresh') },
  ].filter((button) => button.shown);
}

function AskKeptLink({ detail, isMain }: Pick<DrawerActionsProps, 'detail'> & { readonly isMain: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Link
      to={COD_ORDER_ROUTES.detail}
      params={{ orderId: detail.id }}
      search={ASK_KEPT_SEARCH}
      className={cn(
        buttonVariants({ variant: isMain ? 'default' : 'outline' }),
        'h-auto min-h-11 whitespace-normal text-center',
      )}
    >
      {i18n._(askKeptLabelIdOf(detail))}
    </Link>
  );
}

/** What may be done with this parcel. */
export function DrawerActions(props: DrawerActionsProps): ReactNode {
  const { i18n } = useLingui();
  const asksKept = props.detail.canRecordAcceptance;
  const correctsFirst = correctsEndFirst(props.detail);
  const buttons = buttonsOf(props);
  const mainId = correctsFirst ? CORRECT_END_ID : asksKept ? null : buttons[0]?.labelId;
  return (
    <>
      {asksKept && <AskKeptLink detail={props.detail} isMain={!correctsFirst} />}
      {buttons.map(({ labelId, run }) => (
        <TapButton
          key={labelId}
          variant={labelId === mainId ? 'default' : 'outline'}
          disabled={props.actions.busy}
          onClick={run}
        >
          {i18n._(labelId)}
        </TapButton>
      ))}
    </>
  );
}
