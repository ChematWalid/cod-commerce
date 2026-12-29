import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { AcceptanceForm } from '@cod/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { failureMessageIdOf } from '../../hooks/use-settings-write';
import { useDebounced } from '../../hooks/use-debounced';
import { sendAcceptance, useAcceptanceForm, useAcceptanceQuote } from '../acceptance-queries';
import { PRICING_DEBOUNCE_MS } from '../../order-create/constants';
import { EXCHANGE_PREFILL_QUERY_KEY, ORDER_QUERY_KEYS } from '../constants';
import type { OrderDetailDto } from '../dto';
import {
  type AcceptanceDraft,
  canQuote,
  contradictionIn,
  draftOf,
  isChangedMeanwhile,
  isCorrection,
  isSameKept,
  keptUnitsOf,
  mayRecordAcceptance,
  NOTHING_TYPED,
  type QuoteView,
  type TypedAcceptance,
  quoteViewOf,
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
    view: quoteViewOf({ isWanted, asked, shown, isError: quote.isError && !quote.isFetching, data: quote.data }),
    retry: () => void quote.refetch(),
  };
}

function useAcceptanceWrite({ scope, order, onClose }: AcceptanceDialogProps, isUndoing: boolean, reread: () => void) {
  const queryClient = useQueryClient();
  const write = useOrderWrite({
    write: (sent: Parameters<typeof sendAcceptance>[2]) => sendAcceptance(scope, order.id, sent),
    doneId: isUndoing ? 'order-ops.acceptance-undone' : 'order-ops.acceptance-saved',
    onDone: () => {
      void queryClient.invalidateQueries({ queryKey: EXCHANGE_PREFILL_QUERY_KEY });
      onClose();
    },
    onRefused: (_messageId, error) => {
      if (contradictionIn(error) !== null) return;
      reread();
      if (!isChangedMeanwhile(error)) return;
      for (const queryKey of ORDER_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey });
    },
  });
  const contradiction = contradictionIn(write.error);
  const errorId = write.error === null || contradiction !== null ? null : failureMessageIdOf(write.error);
  return { write, contradiction, errorId };
}

export function useAcceptance(props: AcceptanceDialogProps) {
  const mayRecord = mayRecordAcceptance(props.order);
  const read = useAcceptanceForm(props.scope, props.order.id, mayRecord);
  const form = read.data;
  const [typed, setTyped] = useState(NOTHING_TYPED);
  const [wantsUndo, setWantsUndo] = useState(false);
  const isUndoing = wantsUndo && form !== undefined && isCorrection(form);
  const draft = form === undefined ? null : draftOf(form, typed);
  const quote = useQuoteView(props, form, typed);
  const { write, contradiction, errorId } = useAcceptanceWrite(props, isUndoing, () => void read.refetch());
  const send = (): void => {
    if (form === undefined || draft === null) return;
    if (!isUndoing) {
      write.mutate({ kind: 'record', body: recordBodyOf(form, draft, contradiction) });
      return;
    }
    const body = undoBodyOf(form, draft, contradiction);
    if (body !== null) write.mutate({ kind: 'undo', body });
  };
  return {
    ...{ read, form, draft, quote, contradiction, errorId, isUndoing, send },
    isAllowed: mayRecord || write.isPending,
    isPending: write.isPending,
    refusedAt: write.submittedAt,
    waitId: waitOf(isUndoing, form, draft, quote.view),
    change: (update: Partial<AcceptanceDraft>): void => {
      if (form === undefined) return;
      write.reset();
      setTyped(typedOver(form, typed, update));
    },
    undo: (next: boolean): void => {
      write.reset();
      setWantsUndo(next);
    },
  };
}

function waitOf(
  isUndoing: boolean,
  form: AcceptanceForm | undefined,
  draft: AcceptanceDraft | null,
  quote: QuoteView,
): string | null {
  if (form === undefined || draft === null) return null;
  if (isUndoing) return draft.reason.trim() === '' ? 'order-ops.acceptance-wait-reason' : null;
  return waitIdOf(form, draft, quote);
}

export type AcceptanceState = ReturnType<typeof useAcceptance>;
