import { DomainError, FINANCE_ERROR_CODES as C } from '@cod/shared';
import { DetailedError } from '../errors';
import type { CostRight } from './expense';

export class ProductOfAnotherStoreError extends DomainError {
  readonly code = C.PRODUCT_OF_ANOTHER_STORE;

  constructor() {
    super('The product is not in the store the money was spent on');
  }
}

export class ExpenseNotFoundError extends DomainError {
  readonly code = C.EXPENSE_NOT_FOUND;

  constructor() {
    super('The business has no such cost');
  }
}

export class ExpenseEntryNotFoundError extends DomainError {
  readonly code = C.EXPENSE_ENTRY_NOT_FOUND;

  constructor() {
    super('The business booked no such cost');
  }
}

export class OwnSalaryError extends DomainError {
  readonly code = C.OWN_SALARY;

  constructor() {
    super('Nobody corrects their own salary');
  }
}

export class ExpenseStartTooOldError extends DomainError {
  readonly code = C.EXPENSE_START_TOO_OLD;

  constructor() {
    super('A cost starts at most a year back');
  }
}

export class ExpenseDayOutOfRangeError extends DomainError {
  readonly code = C.EXPENSE_DAY_OUT_OF_RANGE;

  constructor() {
    super('A change counts from a day of the cost that is not booked yet');
  }
}

export class ExpenseStopInPastError extends DomainError {
  readonly code = C.EXPENSE_STOP_IN_PAST;

  constructor() {
    super('A cost that is booked stops today or later');
  }
}

export class ExpenseEndedError extends DomainError {
  readonly code = C.EXPENSE_ENDED;

  constructor() {
    super('The cost never falls due again');
  }
}

export class ExpenseAmountMissingError extends DomainError {
  readonly code = 'finance.expense-amount-missing';

  constructor() {
    super('A cost has no amount on a day it falls due');
  }
}

export class ExpensesNotBookedError extends DomainError {
  readonly code = 'finance.expenses-not-booked';

  constructor(expenses: number) {
    super(`${String(expenses)} costs that fall due could not be booked`);
  }
}

export class AdSpendNotFoundError extends DomainError {
  readonly code = C.AD_SPEND_NOT_FOUND;

  constructor() {
    super('The business recorded no such ad spend');
  }
}

export class AdSpendTooOldError extends DomainError {
  readonly code = C.AD_SPEND_TOO_OLD;

  constructor() {
    super('Ad spend is recorded at most a year back');
  }
}

export class AdNotOfProductError extends DomainError {
  readonly code = C.AD_NOT_OF_PRODUCT;

  constructor() {
    super('No order of the product came from the ad');
  }
}

export class RateMissingError extends DetailedError {
  readonly code = C.RATE_MISSING;
  readonly details: { readonly setWithAnyOf: readonly CostRight[] };

  constructor(setWithAnyOf: readonly CostRight[]) {
    super('The currency has no exchange rate on the day');
    this.details = { setWithAnyOf };
  }
}
