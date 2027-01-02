import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import { ACCEPTANCE_REASON_MAX, formatDzdAmount, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { ActionDialog, type ActionSubmit } from '../../../components/action-dialog';
import { ACCEPTANCE_BLOCK_MESSAGE_IDS, ACCEPTANCE_FORBIDDEN_MESSAGE_ID } from '../../../model/return-messages';
import { ACCEPTANCE_DIALOG_TEST_ID } from '../../constants';
import { type AcceptanceDialogProps, type AcceptanceState, useAcceptance } from '../../hooks/use-acceptance';
import { asksCash, canClear, isCorrection, isShut, refusedCountOf, typedCashOf } from '../../model/acceptance';
import { FocusOnOpen } from '../focus-on-open';
import { CardError, CardSkeleton } from '../states';
import { AcceptanceMoney } from './acceptance-money';
import { AcceptanceRefusal } from './acceptance-refusal';
import { KeptUnits } from './kept-units';

const TEXT_IDS = {
  'kept-units': {
    ask: ['order-ops.acceptance-kept-title', 'order-ops.acceptance-kept-body'],
    undo: ['order-ops.acceptance-undo-title', 'order-ops.acceptance-undo-body'],
    undoButton: 'order-ops.acceptance-undo',
  },
  'cash-only': {
    ask: ['order-ops.acceptance-paid-title', 'order-ops.acceptance-paid-body'],
    undo: ['order-ops.acceptance-unpaid-title', 'order-ops.acceptance-unpaid-body'],
    undoButton: 'order-ops.acceptance-unpaid',
  },
} as const;

type Filled = AcceptanceState & {
  readonly form: NonNullable<AcceptanceState['form']>;
  readonly draft: NonNullable<AcceptanceState['draft']>;
};

const isFilled = (state: AcceptanceState): state is Filled => state.form !== undefined && state.draft !== null;

function ReasonField({ draft, isPending, change }: Filled): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('order-ops.acceptance-reason')}
      hint={i18n._('order-ops.detail-discount-note-hint')}
      className="min-h-11"
      maxLength={ACCEPTANCE_REASON_MAX}
      value={draft.reason}
      disabled={isPending}
      onChange={(event) => {
        change({ reason: event.target.value });
      }}
    />
  );
}

function Outcome({ form, draft }: Filled): ReactNode {
  const { i18n } = useLingui();
  const cash = asksCash(form) ? typedCashOf(draft) : null;
  const refused = form.asks === 'cash-only' ? 0 : refusedCountOf(form, draft);
  return (
    <p aria-live="polite" className="text-sm text-pretty empty:hidden">
      {refused > 0 && i18n._('order-ops.acceptance-outcome-goods', { count: refused })}
      {refused > 0 && cash !== null && ' '}
      {cash !== null &&
        i18n._('order-ops.acceptance-outcome-cash', { amount: isolateName(formatDzdAmount(cash, i18n.locale)) })}
    </p>
  );
}

function RecordFields(state: Filled): ReactNode {
  const { i18n } = useLingui();
  const { form, draft, isPending, change, undo } = state;
  const texts = TEXT_IDS[form.asks];
  return (
    <FocusOnOpen key="record" label={i18n._(texts.ask[0])}>
      {form.asks === 'kept-units' && (
        <KeptUnits
          units={form.units}
          kept={draft.kept}
          disabled={isPending}
          onChange={(kept) => {
            change({ kept });
          }}
        />
      )}
      <AcceptanceMoney {...state} />
      {isCorrection(form) && <ReasonField {...state} />}
      <Outcome {...state} />
      {canClear(form) && (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 justify-self-start whitespace-normal"
          disabled={isPending}
          onClick={() => {
            undo(true);
          }}
        >
          {i18n._(texts.undoButton)}
        </Button>
      )}
    </FocusOnOpen>
  );
}

function Blocked({ form }: Pick<Filled, 'form'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <FocusOnOpen label={i18n._(TEXT_IDS[form.asks].ask[0])}>
      {form.blocked !== null && (
        <p role="alert" className="text-sm text-pretty">
          {i18n._(ACCEPTANCE_BLOCK_MESSAGE_IDS[form.blocked])}
        </p>
      )}
      {form.onlyEverything && (
        <p className="text-sm text-pretty">{i18n._('order-ops.acceptance-only-everything')}</p>
      )}
    </FocusOnOpen>
  );
}

function StepFields(state: Filled): ReactNode {
  const { i18n } = useLingui();
  const { form, isUndoing } = state;
  if (form.onlyEverything) return <Blocked form={form} />;
  if (!isUndoing) return <RecordFields {...state} />;
  return (
    <FocusOnOpen key="undo" label={i18n._(TEXT_IDS[form.asks].undo[0])}>
      {isCorrection(form) && <ReasonField {...state} />}
    </FocusOnOpen>
  );
}

function Fields(state: Filled): ReactNode {
  const { i18n } = useLingui();
  const { form, errorId, contradiction, refusedAt, waitId } = state;
  const isSaidAbove = form.blocked !== null && errorId === ACCEPTANCE_BLOCK_MESSAGE_IDS[form.blocked];
  const isRefused = (errorId !== null && !isSaidAbove) || contradiction !== null;
  if (isShut(form)) return <Blocked form={form} />;
  return (
    <>
      <StepFields {...state} />
      {waitId !== null && (
        <p role="status" className="text-muted-foreground text-sm text-pretty">
          {i18n._(waitId)}
        </p>
      )}
      {isRefused && <AcceptanceRefusal key={refusedAt} errorId={errorId} contradiction={contradiction} />}
    </>
  );
}

function Body({ state }: { readonly state: AcceptanceState }): ReactNode {
  const { i18n } = useLingui();
  if (!state.isAllowed) {
    return (
      <p role="alert" className="text-sm text-pretty">
        {i18n._(ACCEPTANCE_FORBIDDEN_MESSAGE_ID)}
      </p>
    );
  }
  if (isFilled(state)) return <Fields {...state} />;
  if (!state.read.isError) return <CardSkeleton />;
  return <CardError messageId="order-ops.acceptance-load-failed" onRetry={() => void state.read.refetch()} />;
}

function useSubmit(state: AcceptanceState): ActionSubmit | undefined {
  const { i18n } = useLingui();
  const { form, contradiction, isUndoing, isAllowed, isPending, waitId, send } = state;
  if (!isAllowed || form === undefined || isShut(form) || contradiction?.mayReverse === false)
    return undefined;
  const plainId = isUndoing ? TEXT_IDS[form.asks].undoButton : 'order-ops.save';
  return {
    label: i18n._(contradiction === null ? plainId : 'order-ops.undo-returns-save'),
    destructive: (isUndoing && isCorrection(form)) || contradiction !== null,
    disabled: waitId !== null,
    pending: isPending,
    onSubmit: send,
  };
}

export function AcceptanceDialog(props: AcceptanceDialogProps): ReactNode {
  const { i18n } = useLingui();
  const state = useAcceptance(props);
  const { form, isUndoing, isAllowed } = state;
  const submit = useSubmit(state);
  const [titleId, bodyId] =
    form === undefined || !isAllowed
      ? ['order-ops.acceptance-title', 'order-ops.acceptance-body']
      : TEXT_IDS[form.asks][isUndoing ? 'undo' : 'ask'];
  const canGoBack = isUndoing && form?.onlyEverything !== true;
  const closeId = canGoBack ? 'order-ops.acceptance-back' : 'order-ops.cancel';
  return (
    <ActionDialog
      testId={ACCEPTANCE_DIALOG_TEST_ID}
      title={i18n._(titleId)}
      description={i18n._(bodyId)}
      closeLabel={i18n._(submit === undefined && !canGoBack ? 'order-ops.goods-back-close' : closeId)}
      onClose={() => {
        if (canGoBack) state.undo(false);
        else state.close();
      }}
      {...(submit === undefined ? {} : { submit })}
    >
      <Body state={state} />
    </ActionDialog>
  );
}
