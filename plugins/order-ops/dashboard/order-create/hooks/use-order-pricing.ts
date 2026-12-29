import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { errorMessageIdOf } from '../../model/api-error';
import { PRICING_DEBOUNCE_MS } from '../constants';
import type { EditPreviewDto, ExchangeQuoteDto, QuoteDto } from '../dto';
import { fieldErrorsOf, type OrderForm } from '../model/form';
import {
  keepingProblems,
  type KnownProblems,
  type LineProblems,
  pricingOfExchangeQuote,
  pricingOfPreview,
  pricingOfQuote,
  type PricingView,
  pricingViewOf,
  sameProblems,
} from '../model/pricing';
import type { PickedUnits } from '../../order-detail/model/line-picks';
import { editBodyOf, type EditRights, exchangeQuoteBodyOf, placementOf } from '../model/requests';
import { useEditPreview, useExchangeQuote, useOrderQuote } from '../queries';
import { useState } from 'react';
import { useDebounced } from './use-debounced';

interface PricingBase {
  readonly scope: StoreScope | null;
  readonly form: OrderForm;
  readonly prefillProblems?: LineProblems;
}

/**
 * A create or duplicate form is priced by the quote of its store, an exchange by the quote of the order it exchanges,
 * an edit by the preview of its order.
 */
export type PricingTarget =
  | (PricingBase & { readonly kind: 'quote'; readonly storeId: string })
  | (PricingBase & { readonly kind: 'exchange'; readonly orderId: string; readonly returned: readonly PickedUnits[] })
  | (PricingBase & {
      readonly kind: 'edit';
      readonly orderId: string;
      readonly storedTotal: number;
      readonly rights: EditRights;
      /** False while the form still equals the order: the preview has nothing to price. */
      readonly changed: boolean;
    });

export interface OrderPricing {
  readonly pricing: PricingView;
  /** Asks the server again: after it said the total changed. */
  readonly refresh: () => void;
}

const answerOf = (
  quote: QuoteDto | undefined,
  preview: EditPreviewDto | undefined,
  exchange: ExchangeQuoteDto | undefined,
  lines: OrderForm['lines'],
): PricingView | null => {
  if (quote !== undefined) return pricingOfQuote(quote, lines);
  if (exchange !== undefined) return pricingOfExchangeQuote(exchange, lines);
  return preview === undefined ? null : pricingOfPreview(preview);
};

/** What the server is asked: a quote of the cart, the exchange's quote, or the edit the order would get. */
const inputOf = (target: PricingTarget): object => {
  if (target.kind === 'quote') return placementOf(target.storeId, target.form);
  if (target.kind === 'exchange') return exchangeQuoteBodyOf(target.form, target.returned);
  return editBodyOf(target.form, target.storedTotal, target.rights);
};

/** Whether there is anything to price: a whole form, and a change for an edit or returned goods for an exchange. */
const isComplete = (target: PricingTarget): boolean => {
  if (fieldErrorsOf(target.form).size > 0) return false;
  if (target.kind === 'edit') return target.changed;
  return target.kind !== 'exchange' || target.returned.length > 0;
};

/** The one query of the target's kind; the others stay off. */
function useServerPrice(target: PricingTarget, settled: object, enabled: boolean) {
  const { scope, kind } = target;
  const orderId = target.kind === 'quote' ? '' : target.orderId;
  const quote = useOrderQuote(scope, settled, enabled && kind === 'quote');
  const preview = useEditPreview(scope, orderId, settled, enabled && kind === 'edit');
  const exchange = useExchangeQuote(scope, orderId, settled, enabled && kind === 'exchange');
  const query = { quote, edit: preview, exchange }[kind];
  return { query, answer: answerOf(quote.data, preview.data, exchange.data, target.form.lines) };
}

const NO_PROBLEMS: LineProblems = new Map();

function useKeptProblems(pricing: PricingView, { form: { lines }, prefillProblems }: PricingBase): PricingView {
  const [known, setKnown] = useState<KnownProblems>({ problems: prefillProblems ?? NO_PROBLEMS, lines });
  const shown = keepingProblems(pricing, known, lines);
  if (!sameProblems(shown.problems, known.problems)) setKnown({ problems: shown.problems, lines });
  return shown;
}

/**
 * The server's total for what the form holds now, once the agent pauses and the form is complete. `pending` covers
 * both the wait and the request, so a total shown for older content is never `ready`.
 */
export function useOrderPricing(target: PricingTarget): OrderPricing {
  const input = inputOf(target);
  const settled = useDebounced(input, PRICING_DEBOUNCE_MS);
  const enabled = isComplete(target) && target.scope !== null;
  const { query, answer } = useServerPrice(target, settled, enabled);
  const current = pricingViewOf({
    enabled,
    caughtUp: JSON.stringify(settled) === JSON.stringify(input),
    fetching: query.isFetching,
    failed: query.isError,
    error: query.error,
    errorId: errorMessageIdOf(query.error),
    lines: target.form.lines,
    answer,
  });
  const pricing = useKeptProblems(current, target);
  return {
    pricing,
    refresh: () => {
      void query.refetch();
    },
  };
}
