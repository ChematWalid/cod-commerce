/**
 * @deprecated The storefront submit contract moved to `packages/shared/src/intake` (D3402). These re-exports keep the
 * storefront compiling until it imports the intake module (plan Task 11).
 */
export {
  orderQuoteMismatchSchema,
  publicOrderAcceptedSchema,
  publicOrderDraftSchema,
  QUOTE_MISMATCH_CODE,
  quoteRequestOfDraft,
  type OrderQuoteMismatch,
  type PublicOrderAccepted,
  type PublicOrderDraft,
  type PublicOrderDraftInput,
} from '../intake';
