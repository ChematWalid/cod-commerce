import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { errorMessageIdOf } from '../../model/api-error';
import { PRICING_DEBOUNCE_MS } from '../constants';
import type { EditPreviewDto, QuoteDto } from '../dto';
import { fieldErrorsOf, type OrderForm } from '../model/form';
import { pricingOfPreview, pricingOfQuote, type PricingView, pricingViewOf } from '../model/pricing';
import { editBodyOf, placementOf } from '../model/requests';
import { useEditPreview, useOrderQuote } from '../queries';
import { useDebounced } from './use-debounced';

interface PricingBase {
  readonly scope: StoreScope | null;
  readonly form: OrderForm;
}

/** A create or duplicate form is priced by the quote of its store; an edit by the preview of its order. */
export type PricingTarget =
  | (PricingBase & { readonly kind: 'quote'; readonly storeId: string })
  | (PricingBase & {
      readonly kind: 'edit';
      readonly orderId: string;
      readonly storedTotal: number;
      readonly mayTypeShipping: boolean;
      /** False while the form still equals the order: the preview has nothing to price. */
      readonly changed: boolean;
    });

export interface OrderPricing {
  readonly pricing: PricingView;
  /** Asks the server again: after it said the total changed. */
  readonly refresh: () => void;
}

const answerOf = (quote: QuoteDto | undefined, preview: EditPreviewDto | undefined): PricingView | null => {
  if (quote !== undefined) return pricingOfQuote(quote);
  return preview === undefined ? null : pricingOfPreview(preview);
};

/** What the server is asked: a quote of the cart, or the edit the order would get. */
const inputOf = (target: PricingTarget): object =>
  target.kind === 'quote'
    ? placementOf(target.storeId, target.form)
    : editBodyOf(target.form, target.storedTotal, target.mayTypeShipping);

/**
 * The server's total for what the form holds now, once the agent pauses and the form is complete. `pending` covers
 * both the wait and the request, so a total shown for older content is never `ready`.
 */
export function useOrderPricing(target: PricingTarget): OrderPricing {
  const { scope, form } = target;
  const isQuote = target.kind === 'quote';
  const complete = fieldErrorsOf(form).size === 0 && (isQuote || target.changed);
  const input = inputOf(target);
  const settled = useDebounced(input, PRICING_DEBOUNCE_MS);
  const enabled = complete && scope !== null;
  const quote = useOrderQuote(scope, settled, enabled && isQuote);
  const preview = useEditPreview(scope, isQuote ? '' : target.orderId, settled, enabled && !isQuote);
  const query = isQuote ? quote : preview;
  const pricing = pricingViewOf({
    enabled,
    caughtUp: JSON.stringify(settled) === JSON.stringify(input),
    fetching: query.isFetching,
    failed: query.isError,
    error: query.error,
    errorId: errorMessageIdOf(query.error),
    answer: answerOf(quote.data, preview.data),
  });
  return {
    pricing,
    refresh: () => {
      void query.refetch();
    },
  };
}
