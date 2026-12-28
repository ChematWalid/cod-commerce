'use client';

import type { StorefrontCartQuoteBodyInput } from '@cod/shared';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { lineNamesOf } from '../cart/cart-lines';
import { type CartLine, cartLinesOf, cartSnapshot, subscribeCart } from '../client/cart-store';
import { type ProductSelection, selectionSnapshot, subscribeSelection } from '../client/product-selection';
import type { FormState } from './form-state';
import { buildCartQuoteBody, withStopdesk } from './quote-request';
import { useChangedPacks } from './use-changed-packs';
import { useLiveQuote } from './use-live-quote';

export type OrderMode = 'product' | 'checkout';

export interface OrderSource {
  readonly mode: OrderMode;
  readonly lineNames: Readonly<Record<string, string>>;
  readonly lineFallback: string;
}

const NO_CODES: readonly string[] = [];
const NO_LINES: readonly CartLine[] = [];
const noSnapshot = (): null => null;

const linesOfSelection = (selection: ProductSelection | null): readonly CartLine[] =>
  selection === null ? NO_LINES : [selection];

function useFormLines(mode: OrderMode) {
  const selection = useSyncExternalStore(subscribeSelection, selectionSnapshot, noSnapshot);
  const cartText = useSyncExternalStore(subscribeCart, cartSnapshot, noSnapshot);
  const wantedLines = useMemo(
    () => (mode === 'product' ? linesOfSelection(selection) : cartLinesOf(cartText)),
    [mode, selection, cartText],
  );
  const picked = mode === 'product' ? selection : null;
  const isChoiceNeeded = picked?.isChoiceNeeded === true;
  return {
    wantedLines,
    lines: isChoiceNeeded ? NO_LINES : wantedLines,
    isChoiceNeeded,
    isPackChanged: picked?.isPackChanged === true,
  };
}

function useQuotes(state: FormState, lines: readonly CartLine[], codes: readonly string[]) {
  const { values } = state;
  const body = useMemo(() => buildCartQuoteBody(values, lines, codes), [values, lines, codes]);
  const otherBody = useMemo(
    (): StorefrontCartQuoteBodyInput | null =>
      body === null ? null : withStopdesk(body, values.deliveryType !== 'desk'),
    [body, values.deliveryType],
  );
  const selected = useLiveQuote(body);
  const other = useLiveQuote(otherBody);
  useChangedPacks(selected.snapshot.quote);
  const retry = (): void => {
    selected.retry();
    other.retry();
  };
  const askAgain = (): void => {
    selected.askAgain();
    other.askAgain();
  };
  return { selected: selected.snapshot, other: other.snapshot, retry, askAgain, adopt: selected.adopt };
}

export function useOrder({ mode, lineNames, lineFallback }: OrderSource, state: FormState) {
  const [codes, setCodes] = useState<readonly string[]>(NO_CODES);
  const formLines = useFormLines(mode);
  const { lines } = formLines;
  const quoteCodes = mode === 'checkout' ? codes : NO_CODES;
  const quotes = useQuotes(state, lines, quoteCodes);
  const summaryNames = useMemo(
    () => (mode === 'checkout' ? lineNamesOf(lines, lineFallback) : lineNames),
    [mode, lines, lineFallback, lineNames],
  );
  return { ...formLines, quotes, codes, quoteCodes, setCodes, summaryNames };
}

export type Order = ReturnType<typeof useOrder>;
