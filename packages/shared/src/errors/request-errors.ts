/** The stable codes of refusals any REST surface answers before its own handler runs. */
export const REQUEST_ERROR_CODES = {
  /** A write that does not say its body is JSON (415): the CSRF guard (D4723, D4981). */
  JSON_REQUIRED: 'request.json-required',
} as const;
