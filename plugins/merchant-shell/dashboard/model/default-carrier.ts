/** The select value of "no default carrier"; no account id looks like it. */
export const NO_CARRIER = 'none';

/** A connected account as the select lists it. */
export interface CarrierOption {
  readonly id: string;
  readonly name: string;
  /** Parcels can't be sent with it yet, so it can't be a store's default. */
  readonly connectOnly?: true;
}

/** What the field shows: nothing to a caller without `delivery.carriers.view`, else the list or how reading it went. */
export type CarrierFieldView =
  | { readonly kind: 'hidden' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'failed' }
  | { readonly kind: 'choose'; readonly options: readonly CarrierOption[] };

/** The select's entries: "no default" first. */
export const carrierChoicesOf = (
  options: readonly CarrierOption[],
  noneLabel: string,
): readonly { readonly value: string; readonly label: string }[] => [
  { value: NO_CARRIER, label: noneLabel },
  ...options.map(({ id, name }) => ({ value: id, label: name })),
];

/** The stored value of a chosen entry. */
export const carrierIdOf = (value: string): string | null => (value === NO_CARRIER ? null : value);

/** The field's view from the caller's key and how the list's read went. */
export function carrierFieldView(
  canView: boolean,
  read: { readonly data: readonly CarrierOption[] | undefined; readonly isError: boolean },
): CarrierFieldView {
  if (!canView) return { kind: 'hidden' };
  if (read.isError) return { kind: 'failed' };
  if (read.data === undefined) return { kind: 'loading' };
  return { kind: 'choose', options: read.data.filter(({ connectOnly }) => connectOnly !== true) };
}
