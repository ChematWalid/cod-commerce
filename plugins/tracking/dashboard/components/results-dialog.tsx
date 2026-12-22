import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import type { ParcelActionKind, ParcelActionResult } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { RESULTS_TEST_ID } from '../constants';
import type { ParcelActions } from '../hooks/use-parcel-actions';
import { codeMessageIdOf } from '../model/errors';
import { TapButton } from './atoms';
import { Modal } from './modal';

const TITLE_IDS: Readonly<Record<ParcelActionKind, string>> = {
  undispatch: 'tracking.results-undispatch',
  validate: 'tracking.results-validate',
  refresh: 'tracking.results-refresh',
};

function ResultText({ result }: { readonly result: ParcelActionResult }): ReactNode {
  const { i18n } = useLingui();
  if (result.status === 'open') return i18n._('tracking.result-open');
  if (result.status === 'done') return i18n._('tracking.result-done');
  return <span className="text-destructive">{i18n._(codeMessageIdOf(result.code))}</span>;
}

/** Each order's answer as the carriers give it; closing does not stop what was asked. */
export function ResultsDialog({
  run,
  onClose,
}: {
  readonly run: NonNullable<ParcelActions['run']>;
  readonly onClose: () => void;
}): ReactNode {
  const { i18n } = useLingui();
  const { results } = run;
  const open = results === undefined || results.some(({ status }) => status === 'open');
  return (
    <Modal
      testId={RESULTS_TEST_ID}
      title={i18n._(TITLE_IDS[run.kind])}
      description={i18n._(open ? 'tracking.results-waiting' : 'tracking.results-over')}
      closeLabel={i18n._('tracking.close')}
      onClose={onClose}
    >
      <ul aria-live="polite" aria-busy={open && !run.pollFailed} className="grid gap-2 text-sm">
        {results?.map((result) => (
          <li key={result.id} className="grid gap-1 border-b pb-2 last:border-b-0">
            <span className="font-medium">
              <LtrRun>{run.numbers.get(result.id) ?? result.id}</LtrRun>
            </span>
            <ResultText result={result} />
          </li>
        ))}
      </ul>
      {run.pollFailed && (
        <div role="alert" className="grid justify-items-start gap-2 text-sm">
          <p>{i18n._('tracking.poll-failed')}</p>
          <TapButton variant="outline" onClick={run.retry}>
            {i18n._('tracking.retry')}
          </TapButton>
        </div>
      )}
    </Modal>
  );
}
