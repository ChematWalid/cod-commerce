import { useLingui } from '@lingui/react';
import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { ReactNode } from 'react';
import { BULK_BAR_TEST_ID } from '../constants';
import type { OrderNumbers, ParcelActions } from '../hooks/use-parcel-actions';
import type { PageDialog } from './page-dialogs';

interface BulkBarProps {
  readonly numbers: OrderNumbers;
  readonly canDispatch: boolean;
  readonly canPrint: boolean;
  /** Holds `tracking.update` and the business uses label statuses. */
  readonly canLabel: boolean;
  readonly actions: ParcelActions;
  readonly onDialog: (dialog: PageDialog) => void;
  readonly onClear: () => void;
}

/** The bar's buttons the caller holds the permission for; `waits` ones wait for the request being sent. */
function buttonsOf({ numbers, canDispatch, canPrint, canLabel, actions, onDialog }: BulkBarProps) {
  const ids = [...numbers.keys()];
  const ask = (kind: 'validate' | 'refresh') => () => {
    actions.start(kind, numbers);
  };
  const open = (dialog: PageDialog) => () => {
    onDialog(dialog);
  };
  return [
    { shown: canDispatch, labelId: 'tracking.validate', waits: true, run: ask('validate') },
    { shown: canDispatch, labelId: 'tracking.undispatch', waits: true, run: open({ type: 'undispatch', numbers }) },
    { shown: true, labelId: 'tracking.refresh', waits: true, run: ask('refresh') },
    { shown: canPrint, labelId: 'tracking.print-labels', waits: false, run: open({ type: 'labels', ids }) },
    { shown: canLabel, labelId: 'tracking.set-label', waits: false, run: open({ type: 'label-status', ids }) },
  ].filter((button) => button.shown);
}

/** What can be done with the ticked parcels; the server answers each order on its own. */
export function BulkBar(props: BulkBarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <section
      aria-label={i18n._('tracking.bulk-actions')}
      data-testid={BULK_BAR_TEST_ID}
      className="bg-card sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-lg border p-3 shadow-md"
    >
      <p role="status" className="text-sm font-medium">
        {i18n._('tracking.selected', { count: props.numbers.size })}
      </p>
      {buttonsOf(props).map(({ labelId, waits, run }, index) => (
        <TapButton
          key={labelId}
          variant={index === 0 ? 'default' : 'outline'}
          disabled={waits && props.actions.busy}
          onClick={run}
        >
          {i18n._(labelId)}
        </TapButton>
      ))}
      <TapButton variant="ghost" onClick={props.onClear}>
        {i18n._('tracking.clear-selection')}
      </TapButton>
    </section>
  );
}
