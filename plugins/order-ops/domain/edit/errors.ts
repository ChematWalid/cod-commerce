import { type CartRefusal, cartRefusalOf, DomainError, type LineProblem, type OrderEditPreview } from '@cod/shared';
import { ORDER_OPS_ERROR_CODES } from '../constants';

/** An edit refused for a reason its code names alone (not editable, nothing to edit, stock, payment, limits). */
export class OrderEditRefusedError extends DomainError {
  constructor(readonly code: string) {
    super(`The order edit was refused: ${code}`);
  }
}

const CODE_OF_CART_REFUSAL: Readonly<Record<CartRefusal, string>> = {
  unavailable: ORDER_OPS_ERROR_CODES.EDIT_VARIANT_UNAVAILABLE,
  pack: ORDER_OPS_ERROR_CODES.PACK_REFUSED,
  'too-many-units': ORDER_OPS_ERROR_CODES.TOO_MANY_UNITS,
  'too-many-products': ORDER_OPS_ERROR_CODES.TOO_MANY_PRODUCTS,
};

export class EditedCartRefusedError extends DomainError {
  readonly code: string;
  constructor(readonly lineProblems: readonly LineProblem[]) {
    super('Some lines of the edited order cannot be ordered as they are');
    this.code = CODE_OF_CART_REFUSAL[cartRefusalOf(lineProblems)];
  }
}

/** The edit re-priced to another total than the agent's `expectedTotal` (D4301); `preview` is the fresh one. */
export class OrderTotalChangedError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.ORDER_TOTAL_CHANGED;
  constructor(readonly preview: OrderEditPreview) {
    super('The order total changed since the preview');
  }
}

/** The manual discount a removal names is not on the order (another order's or business's is the same, ADR 0002). */
export class ManualDiscountNotFoundError extends DomainError {
  readonly code = ORDER_OPS_ERROR_CODES.MANUAL_DISCOUNT_NOT_FOUND;
  constructor() {
    super('The manual discount was not found');
  }
}
