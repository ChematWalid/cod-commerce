import { type CartRefusal, cartRefusalOf, type HoldUnavailableReason, type LineProblem } from '@cod/shared';

const HOLD_REFUSAL: Readonly<Record<CartRefusal, HoldUnavailableReason>> = {
  unavailable: 'cart_unavailable',
  pack: 'pack_changed',
  'too-many-units': 'too_many_units',
  'too-many-products': 'too_many_products',
};

export const holdRefusalOf = (lineProblems: readonly LineProblem[]): HoldUnavailableReason =>
  HOLD_REFUSAL[cartRefusalOf(lineProblems)];
