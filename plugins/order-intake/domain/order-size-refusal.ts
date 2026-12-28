import { type OrderSizeReason, orderSizeReasonOf, type PackProblem } from '@cod/shared';

const REFUSAL_OF_SIZE = {
  'too-many-units': 'too_many_units',
  'too-many-products': 'too_many_products',
} as const satisfies Record<OrderSizeReason, string>;

export type OrderSizeRefusal = (typeof REFUSAL_OF_SIZE)[OrderSizeReason];

export function orderSizeRefusalOf(problems: readonly PackProblem[]): OrderSizeRefusal | null {
  const reason = orderSizeReasonOf(problems);
  return reason === null ? null : REFUSAL_OF_SIZE[reason];
}
