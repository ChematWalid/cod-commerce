import { cartLineKeyOf } from '@cod/shared';
import type { CartLine } from './cart-store';

export interface ProductSelection extends CartLine {
  readonly isChoiceNeeded: boolean;
  readonly isPackChanged: boolean;
}

let current: ProductSelection | null = null;
const listeners = new Set<() => void>();

const isSame = (left: ProductSelection, right: ProductSelection): boolean =>
  cartLineKeyOf(left) === cartLineKeyOf(right) &&
  left.quantity === right.quantity &&
  left.isChoiceNeeded === right.isChoiceNeeded &&
  left.isPackChanged === right.isPackChanged;

export function publishSelection(next: ProductSelection | null): void {
  if (next === current || (next !== null && current !== null && isSame(next, current))) return;
  current = next;
  listeners.forEach((listener) => {
    listener();
  });
}

export function subscribeSelection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function selectionSnapshot(): ProductSelection | null {
  return current;
}
