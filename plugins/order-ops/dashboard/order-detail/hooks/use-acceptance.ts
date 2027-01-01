import { type StoreScope, useHeldPermissions } from '@cod/plugin-merchant-shell/shell-api';
import type { AcceptanceForm } from '@cod/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { failureMessageIdOf } from '../../hooks/use-settings-write';
import { useDebounced } from '../../hooks/use-debounced';
import { sendAcceptance, useAcceptanceForm, useAcceptanceQuote } from '../acceptance-queries';
import { PRICING_DEBOUNCE_MS } from '../../order-create/constants';
import { EXCHANGE_PREFILL_QUERY_KEY, ORDER_QUERY_KEYS } from '../constants';
import type { OrderDetailDto } from '../dto';
import {
  type AcceptanceContradiction,
  type AcceptanceDraft,
  canQuote,
  contradictionIn,
  draftOf,
  isAnswerLost,
  isChangedMeanwhile,
  canClear,
  isCorrection,
  isOtherVersion,
  isReadForbidden,
  isSameKept,
  keptUnitsOf,
  lacksAcceptanceKey,
  NOTHING_TYPED,
  type QuoteView,
  type TypedAcceptance,
  quoteViewOf,
  reasonWaitIdOf,
  recordBodyOf,
  typedOver,
  undoBodyOf,
  waitIdOf,
} from '../model/acceptance';
import { useOrderWrite } from './use-order-write';

export interface AcceptanceDialogProps {
  readonly scope: StoreScope | null;
  readonly order: OrderDetailDto;
  readonly onClose: () => void;
}

function useQuoteView(
  { scope, order }: AcceptanceDialogProps,
  form: AcceptanceForm | undefined,
  typed: TypedAcceptance,
): { readonly view: QuoteView; readonly retry: () => void } {
  const settled = useDebounced(typed, PRICING_DEBOUNCE_MS);
  const keptIn = (from: TypedAcceptance) => (form === undefined ? [] : keptUnitsOf(form, draftOf(form, from)));
  const asked = keptIn(typed);
  const shown = keptIn(settled);
  const isWanted = form !== undefined && canQuote(form, draftOf(form, typed));
  const quote = useAcceptanceQuote(scope, order.id, shown, isWanted && isSameKept(asked, shown));
  return {
    view: quoteViewOf({
      isWanted,
      asked,
      shown,
      isError: quote.isError && !quote.isFetching,
      isPlaceholderData: quote.isPlaceholderData,
      data: quote.data,
    }),
    retry: () => void quote.refetch(),
  };
}

function useAcceptanceWrite({ scope, order, onClose }: AcceptanceDialogProps, isUndoing: boolean, reread: () => void) {
  const queryClient = useQueryClient();
  const isPageBehind = useRef(false);
  const refreshPage = (): void => {
    for (const queryKey of [...ORDER_QUERY_KEYS, EXCHANGE_PREFILL_QUERY_KEY])
      void queryClient.invalidateQueries({ queryKey });
  };
  const write = useOrderWrite({
    write: (sent: Parameters<typeof sendAcceptance>[2]) => sendAcceptance(scope, order.id, sent),
    doneId: isUndoing ? 'order-ops.acceptance-undone' : 'order-ops.acceptance-saved',
    onDone: () => {
      void queryClient.invalidateQueries({ queryKey: EXCHANGE_PREFILL_QUERY_KEY });
      onClose();
    },
    onRefused: (_messageId, error) => {
      if (isAnswerLost(error)) {
        isPageBehind.current = true;
        return;
      }
      if (contradictionIn(error) !== null) return;
      reread();
      if (isChangedMeanwhile(error)) refreshPage();
    },
  });
  const close = (): void => {
    if (isPageBehind.current) refreshPage();
    onClose();
  };
  const contradiction = contradictionIn(write.error);
  const errorId = write.error === null || contradiction !== null ? null : failureMessageIdOf(write.error);
  return { write, contradiction, errorId, close };
}

function useSeenVersion(form: AcceptanceForm | undefined) {
  const [seen, setSeen] = useState<string | null>();
  const version = form?.version;
  if (seen === undefined && version !== undefined) setSeen(version);
  return {
    isChanged: isOtherVersion(seen, form),
    accept: (): void => {
      setSeen(version);
    },
  };
}

function useTypedAnswer(form: AcceptanceForm | undefined) {
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const [wantsUndo, setWantsUndo] = useState(false);
  const isUndoing = wantsUndo && form !== undefined && canClear(form);
  return {
    ...{ typed, isUndoing, setWantsUndo },
    isTakingBack: isUndoing && isCorrection(form),
    draft: form === undefined ? null : draftOf(form, typed),
    type: (update: Partial<AcceptanceDraft>): void => {
      if (form !== undefined) setTyped(typedOver(form, typed, update));
    },
  };
}

export function useAcceptance(props: AcceptanceDialogProps) {
  const held = useHeldPermissions(props.scope);
  const read = useAcceptanceForm(props.scope, props.order.id);
  const form = read.data;
  const seen = useSeenVersion(form);
  const { typed, draft, isUndoing, isTakingBack, type, setWantsUndo } = useTypedAnswer(form);
  const quote = useQuoteView(props, form, typed);
  const reread = (): void => void read.refetch();
  const { write, contradiction, errorId, close } = useAcceptanceWrite(props, isTakingBack, reread);
  const restart = (): void => {
    write.reset();
    seen.accept();
  };
  return {
    ...{ read, form, draft, quote, contradiction, isUndoing, close },
    errorId: errorId ?? (seen.isChanged ? 'order-ops.acceptance-changed' : null),
    isAllowed: form === undefined ? !isReadForbidden(read.error) : !lacksAcceptanceKey(held, form),
    isPending: write.isPending,
    refusedAt: write.submittedAt,
    waitId: waitOf(isUndoing, form, draft, quote.view),
    send: (): void => {
      const sent = writeOf(isUndoing, form, draft, contradiction);
      if (sent === null) return;
      seen.accept();
      write.mutate(sent);
    },
    change: (update: Partial<AcceptanceDraft>): void => {
      restart();
      type(update);
    },
    undo: (next: boolean): void => {
      restart();
      setWantsUndo(next);
    },
  };
}

function writeOf(
  isUndoing: boolean,
  form: AcceptanceForm | undefined,
  draft: AcceptanceDraft | null,
  contradiction: AcceptanceContradiction | null,
): Parameters<typeof sendAcceptance>[2] | null {
  if (form === undefined || draft === null) return null;
  if (!isUndoing) return { kind: 'record', body: recordBodyOf(form, draft, contradiction) };
  if (form.asks === 'cash-only') return { kind: 'record', body: recordBodyOf(form, { ...draft, cash: '0' }, null) };
  const body = undoBodyOf(form, draft, contradiction);
  return body === null ? null : { kind: 'undo', body };
}

function waitOf(
  isUndoing: boolean,
  form: AcceptanceForm | undefined,
  draft: AcceptanceDraft | null,
  quote: QuoteView,
): string | null {
  if (form === undefined || draft === null) return null;
  if (isUndoing) return reasonWaitIdOf(form, draft);
  return waitIdOf(form, draft, quote);
}

export type AcceptanceState = ReturnType<typeof useAcceptance>;
