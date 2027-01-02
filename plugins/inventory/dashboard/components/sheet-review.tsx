import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { StockSheetPreview } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Progress } from '@vendure/dashboard';
import { type ReactNode, useEffect } from 'react';
import { SHEET_RESULT_TEST_ID } from '../constants';
import { useSheetRun } from '../hooks/use-sheet-run';
import { useWords } from '../hooks/use-words';
import { canGoOnAfter, sheetErrorWordsOf } from '../model/errors';
import { savedCountOf, type SheetStep } from '../model/sheet-run';
import { LeftOutRows } from './left-out-rows';
import { ChangeFigures, PagedRows, RowIdentity } from './sheet-rows';

type Running = ReturnType<typeof useSheetRun>;

interface SheetReviewProps {
  readonly scope: StoreScope | null;
  readonly preview: StockSheetPreview;
  readonly onRestart: () => void;
  readonly onFinish: () => void;
  readonly onStep: (step: SheetStep) => void;
}

function Counts({ preview }: { readonly preview: StockSheetPreview }): ReactNode {
  const { i18n } = useLingui();
  const { changes, unchangedCount, keptLowQuantityCount } = preview;
  return (
    <ul className="grid gap-1 text-sm">
      <li className="font-medium">{i18n._('inventory.sheet-changes', { count: changes.length })}</li>
      {unchangedCount > 0 && <li>{i18n._('inventory.sheet-unchanged', { count: unchangedCount })}</li>}
      {keptLowQuantityCount > 0 && <li>{i18n._('inventory.sheet-kept-low', { count: keptLowQuantityCount })}</li>}
    </ul>
  );
}

function Changes({ preview }: { readonly preview: StockSheetPreview }): ReactNode {
  const { i18n } = useLingui();
  if (preview.changes.length === 0) return null;
  return (
    <PagedRows label={i18n._('inventory.sheet-changes', { count: preview.changes.length })} rows={preview.changes}>
      {(change) => (
        <>
          <RowIdentity row={change} />
          <ChangeFigures change={change} />
        </>
      )}
    </PagedRows>
  );
}

function RunProgress({ preview, running }: { readonly preview: StockSheetPreview; readonly running: Running }) {
  const { i18n } = useLingui();
  const total = preview.changes.length;
  const { leftCount } = running.run;
  const label = i18n._('inventory.sheet-saving', { count: Math.min(leftCount, total) });
  return (
    <div role="status" className="grid max-w-xl gap-2">
      <p className="text-sm">{label}</p>
      <Progress aria-label={label} value={Math.max(0, total - leftCount)} max={total} />
    </div>
  );
}

function RunProblem({ error, saved }: { readonly error: unknown; readonly saved: number }): ReactNode {
  const { i18n } = useLingui();
  const { say, language } = useWords();
  return (
    <div role="alert" className="grid gap-1 text-sm">
      <p className="text-destructive">{say(sheetErrorWordsOf(error, language))}</p>
      <p>{i18n._('inventory.sheet-saved-so-far', { count: saved })}</p>
    </div>
  );
}

interface ReviewButtonsProps extends Pick<SheetReviewProps, 'onRestart'> {
  readonly running: Running;
  readonly canSave: boolean;
}

function ReviewButtons({ running, canSave, onRestart }: ReviewButtonsProps): ReactNode {
  const { i18n } = useLingui();
  const { step, error, go } = running;
  const isRunning = step === 'saving';
  const isStopped = step === 'stopped';
  return (
    <div className="flex flex-wrap gap-2">
      {canSave && (!isStopped || canGoOnAfter(error)) && (
        <TapButton disabled={isRunning} aria-busy={isRunning} onClick={go}>
          {i18n._(isStopped ? 'inventory.sheet-go-on' : 'inventory.sheet-confirm')}
        </TapButton>
      )}
      <TapButton variant="outline" disabled={isRunning} onClick={onRestart}>
        {i18n._('inventory.sheet-other')}
      </TapButton>
    </div>
  );
}

function SheetDone({
  saved,
  onRestart,
  onFinish,
}: Pick<SheetReviewProps, 'onRestart' | 'onFinish'> & { saved: number }) {
  const { i18n } = useLingui();
  return (
    <div data-testid={SHEET_RESULT_TEST_ID} className="grid gap-3">
      <p role="status" className="font-medium">
        {i18n._('inventory.sheet-saved', { count: saved })}
      </p>
      <div className="flex flex-wrap gap-2">
        <TapButton onClick={onFinish}>{i18n._('inventory.sheet-see-stock')}</TapButton>
        <TapButton variant="outline" onClick={onRestart}>
          {i18n._('inventory.sheet-other')}
        </TapButton>
      </div>
    </div>
  );
}

export function SheetReview({ scope, preview, onRestart, onFinish, onStep }: SheetReviewProps): ReactNode {
  const running = useSheetRun(scope, preview);
  const { run, step, error } = running;
  const saved = savedCountOf(preview, run);
  useEffect(() => {
    onStep(step);
  }, [step, onStep]);
  return (
    <div className="grid grid-cols-1 gap-4">
      {step === 'done' ? <SheetDone {...{ saved, onRestart, onFinish }} /> : <Counts preview={preview} />}
      {step === 'saving' && <RunProgress preview={preview} running={running} />}
      {step === 'stopped' && <RunProblem error={error} saved={saved} />}
      {step !== 'done' && (
        <ReviewButtons running={running} canSave={preview.changes.length > 0} onRestart={onRestart} />
      )}
      <LeftOutRows rows={run.leftOut} />
      {step === 'review' && <Changes preview={preview} />}
    </div>
  );
}
