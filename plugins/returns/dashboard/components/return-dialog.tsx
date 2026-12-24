import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, type ReturnRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { type Settled, useProcessReturn } from '../hooks/use-process-return';
import { errorMessageIdOf } from '../model/errors';
import { bodyOf, expectedOf } from '../model/split';
import { useReturn } from '../queries';
import { CancelReturn } from './cancel-return';
import { numberOf } from './cells';
import { LoadError, LoadingRows } from './list-states';
import { Modal } from './modal';
import { EMPTY_DRAFT, type ProcessDraft, ProcessFields } from './process-fields';
import { ReadOnlyReturn } from './read-only';

export interface DialogActions {
  readonly scope: StoreScope | null;
  readonly canProcess: boolean;
  /** Whether the caller may cancel returns; {@link DialogActions.isCancellable} says which. */
  readonly canCancel: boolean;
  readonly isCancellable: (row: ReturnRow) => boolean;
  readonly onSettled: (row: ReturnRow, result: Settled) => void;
  readonly onCancelled: (row: ReturnRow) => void;
  readonly onClose: () => void;
}

const HINT_IDS: Readonly<Record<ReturnRow['kind'], string>> = {
  undelivered: 'returns.hint-undelivered',
  'after-delivery': 'returns.hint-after-delivery',
  exchange: 'returns.hint-exchange',
};

interface DialogBodyProps {
  readonly row: ReturnRow;
  readonly actions: DialogActions;
  readonly draft: ProcessDraft;
  readonly onDraft: (draft: ProcessDraft) => void;
  readonly error: unknown;
}

/** The fields of an open return, or what it holds; a failure that left it open; the way to cancel it. */
function DialogBody({ row, actions, draft, onDraft, error }: DialogBodyProps): ReactNode {
  const { i18n } = useLingui();
  const isOpen = row.processedAt === null;
  return (
    <>
      {isOpen && actions.canProcess ? (
        <ProcessFields products={expectedOf(row.items)} draft={draft} onChange={onDraft} />
      ) : (
        <ReadOnlyReturn row={row} />
      )}
      {error !== null && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._(errorMessageIdOf(error))}
        </p>
      )}
      {isOpen && actions.canCancel && actions.isCancellable(row) && (
        <CancelReturn
          scope={actions.scope}
          row={row}
          onCancelled={() => {
            actions.onCancelled(row);
          }}
        />
      )}
    </>
  );
}

/** One return: say what arrived and process it, or read where a processed one's units went. */
export function ReturnDialog({ row, ...actions }: DialogActions & { readonly row: ReturnRow }): ReactNode {
  const { i18n } = useLingui();
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const isOpen = row.processedAt === null;
  const process = useProcessReturn(actions.scope, row.id, (result) => {
    actions.onSettled(row, result);
  });
  const submit = {
    label: i18n._('returns.process-return'),
    pending: process.pending,
    onSubmit: () => {
      process.submit(bodyOf(expectedOf(row.items), draft.arrivals, draft.notes));
    },
  };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('returns.dialog-title', { number: isolateLtr(numberOf(row)) })}
      description={i18n._(isOpen ? HINT_IDS[row.kind] : 'returns.hint-processed')}
      closeLabel={i18n._('returns.close')}
      submit={isOpen && actions.canProcess ? submit : undefined}
      onClose={actions.onClose}
    >
      <DialogBody row={row} actions={actions} draft={draft} onDraft={setDraft} error={process.error} />
    </Modal>
  );
}

/** The dialog of a return named by the page's address. */
export function ReturnDialogById({ id, ...actions }: DialogActions & { readonly id: string }): ReactNode {
  const { i18n } = useLingui();
  const found = useReturn(actions.scope, id);
  if (found.data !== undefined) return <ReturnDialog key={id} row={found.data} {...actions} />;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('returns.dialog-loading')}
      description={i18n._('returns.dialog-loading-hint')}
      closeLabel={i18n._('returns.close')}
      onClose={actions.onClose}
    >
      {found.isError ? <LoadError error={found.error} onRetry={() => void found.refetch()} /> : <LoadingRows />}
    </Modal>
  );
}
