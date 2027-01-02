import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import type { TrackingDetail, UnheardReason } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode, RefObject } from 'react';
import type { OrderNumbers, ParcelActions } from '../hooks/use-parcel-actions';
import type { TrackingSearch } from '../model/tracking-search';
import { EndDialog } from './end-dialogs';
import { ExportDialog } from './export-dialog';
import { LabelStatusDialog } from './label-status-dialog';
import { LabelsDialog } from './labels-dialog';
import { type FinalMove, FinalMoveDialog, StatusDialog } from './move-dialogs';
import { ResultsDialog } from './results-dialog';

/** The one dialog the list or the drawer has open. */
export type PageDialog =
  | { readonly type: 'undispatch'; readonly numbers: OrderNumbers }
  | { readonly type: 'status'; readonly id: string; readonly number: string }
  | { readonly type: 'close'; readonly id: string; readonly number: string }
  | {
      readonly type: 'deliver' | 'return';
      readonly id: string;
      readonly number: string;
      readonly unheard: UnheardReason | null;
      readonly silentDays: number | null;
    }
  | { readonly type: 'labels' | 'label-status'; readonly ids: readonly string[] }
  | { readonly type: 'end'; readonly detail: TrackingDetail }
  | { readonly type: 'export'; readonly pageIds: readonly string[] };

export interface PageDialogsProps {
  readonly scope: StoreScope | null;
  readonly search: TrackingSearch;
  readonly dialog: PageDialog | null;
  readonly actions: ParcelActions;
  readonly heading: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

function UndispatchDialog({
  numbers,
  actions,
  onClose,
}: { readonly numbers: OrderNumbers } & Pick<PageDialogsProps, 'actions' | 'onClose'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <Modal
      title={i18n._('tracking.undispatch-title')}
      description={i18n._('tracking.undispatch-body', { count: numbers.size })}
      closeLabel={i18n._('tracking.go-back')}
      submit={{
        label: i18n._('tracking.undispatch-confirm'),
        destructive: true,
        onSubmit: () => {
          actions.start('undispatch', numbers);
          onClose();
        },
      }}
      onClose={onClose}
    />
  );
}

type FinalDialog = Extract<PageDialog, { type: 'deliver' | 'return' | 'close' }>;

const silentDaysOf = (dialog: FinalDialog): number | null => (dialog.type === 'close' ? null : dialog.silentDays);

const moveOf = (dialog: FinalDialog): FinalMove =>
  dialog.type === 'close' || dialog.unheard === null ? dialog.type : `${dialog.type}-${dialog.unheard}`;

function ChosenDialog({
  scope,
  search,
  dialog,
  actions,
  heading,
  onClose,
}: PageDialogsProps & { readonly dialog: PageDialog }): ReactNode {
  switch (dialog.type) {
    case 'undispatch':
      return <UndispatchDialog numbers={dialog.numbers} actions={actions} onClose={onClose} />;
    case 'status':
      return <StatusDialog scope={scope} id={dialog.id} number={dialog.number} onClose={onClose} />;
    case 'deliver':
    case 'return':
    case 'close':
      return (
        <FinalMoveDialog
          move={moveOf(dialog)}
          scope={scope}
          id={dialog.id}
          number={dialog.number}
          silentDays={silentDaysOf(dialog)}
          heading={heading}
          onClose={onClose}
        />
      );
    case 'end':
      return <EndDialog scope={scope} detail={dialog.detail} heading={heading} onClose={onClose} />;
    case 'labels':
      return <LabelsDialog scope={scope} ids={dialog.ids} onClose={onClose} />;
    case 'label-status':
      return <LabelStatusDialog scope={scope} ids={dialog.ids} onClose={onClose} />;
    case 'export':
      return <ExportDialog scope={scope} search={search} pageIds={dialog.pageIds} onClose={onClose} />;
  }
}

/** The open dialog and the results of what was asked of carriers. */
export function PageDialogs(props: PageDialogsProps): ReactNode {
  const { dialog, actions } = props;
  return (
    <>
      {dialog !== null && <ChosenDialog {...props} dialog={dialog} />}
      {actions.run !== null && <ResultsDialog run={actions.run} onClose={actions.close} />}
    </>
  );
}
