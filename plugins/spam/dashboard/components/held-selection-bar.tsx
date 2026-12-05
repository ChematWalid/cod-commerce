import type { HeldOrderView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Checkbox } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { CHECKBOX_TARGET, DISCARD_ALL_TEST_ID } from '../constants';
import type { HeldActions } from '../hooks/use-held-actions';
import type { CountMessage } from '../model/held-count';
import { BULK_MAX, deviceKeysOf, type SelectionState } from '../model/held-selection';

export interface SelectionBarProps {
  /** What the count line says while nothing is ticked. */
  readonly count: CountMessage;
  /** The ticked orders among the shown. */
  readonly selected: readonly HeldOrderView[];
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly actions: HeldActions;
  /** How much of the shown rows is ticked, and the phone's tick-all. */
  readonly state: SelectionState;
  readonly onTickAll: (on: boolean) => void;
  /** Called once a bulk action has run, with the orders it could not act on: their ticks stay, the others go. */
  readonly onDone: (failed: readonly HeldOrderView[]) => void;
}

/** The ticked count, saying when no more can be ticked. */
const selectedMessageOf = (count: number): string =>
  count >= BULK_MAX ? 'spam.selected-count-max' : 'spam.selected-count';

/** The count line, or how many are ticked; polite, so a screen reader hears it change. */
function Status({ count, selected }: Pick<SelectionBarProps, 'count' | 'selected'>): ReactNode {
  const { i18n } = useLingui();
  const text =
    selected.length > 0
      ? i18n._(selectedMessageOf(selected.length), { count: selected.length })
      : i18n._(count.id, count.values);
  return (
    <p aria-live="polite" className="text-sm font-medium">
      {text}
    </p>
  );
}

/** What the ticked rows can be given: Not spam, Discard, and for a caller who may block, Discard and block device. */
function BulkButtons({ selected, busy, actions, onDone }: SelectionBarProps): ReactNode {
  const { i18n } = useLingui();
  const devices = deviceKeysOf(selected);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        disabled={busy}
        onClick={() => {
          void actions.releaseMany(selected).then(onDone);
        }}
      >
        {i18n._('spam.action-release')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => {
          void actions.discardMany(selected).then(onDone);
        }}
      >
        {i18n._('spam.action-discard')}
      </Button>
      {actions.canBlock && (
        <Button
          size="sm"
          variant="outline"
          className="text-destructive"
          disabled={busy || devices.length === 0}
          onClick={() => {
            actions.setBlocking({ deviceKeys: devices, ticked: true });
          }}
        >
          {i18n._('spam.action-block-selected')}
        </Button>
      )}
    </div>
  );
}

/**
 * Above the rows: how many are held, or how many are ticked with what to do to them. With nothing ticked a manager
 * still has Discard all, quiet and next to the count it would clear.
 */
export function SelectionBar(props: SelectionBarProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        {/* From `md` the table header holds this tick; the phone's cards have none. */}
        {props.canManage && (
          <Checkbox
            className={`${CHECKBOX_TARGET} md:hidden`}
            aria-label={i18n._('spam.select-all')}
            checked={props.state === 'all'}
            indeterminate={props.state === 'some'}
            onCheckedChange={() => {
              props.onTickAll(props.state === 'none');
            }}
          />
        )}
        <Status count={props.count} selected={props.selected} />
      </div>
      {props.canManage && props.selected.length > 0 && <BulkButtons {...props} />}
      {props.canManage && props.selected.length === 0 && (
        <Button
          size="sm"
          variant="ghost"
          className="text-destructive"
          data-testid={DISCARD_ALL_TEST_ID}
          disabled={props.busy}
          onClick={() => {
            props.actions.setConfirmingAll(true);
          }}
        >
          {i18n._('spam.action-discard-all')}
        </Button>
      )}
    </div>
  );
}
