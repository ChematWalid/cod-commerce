/** The variant and quantity picked on a product page, which the COD form of the same page orders. */
export interface ProductSelection {
  readonly variantId: string;
  readonly quantity: number;
}

let current: ProductSelection | null = null;
const listeners = new Set<() => void>();

/** Tells the form of this page what the picker selected; `null` when no variant matches the options. */
export function publishSelection(next: ProductSelection | null): void {
  const same =
    next !== null && current !== null && next.variantId === current.variantId && next.quantity === current.quantity;
  if (same || next === current) return;
  current = next;
  listeners.forEach((listener) => {
    listener();
  });
}

/** Subscribes to selection changes; returns the unsubscribe. */
export function subscribeSelection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The selection now, a stable reference between changes (for `useSyncExternalStore`). */
export function selectionSnapshot(): ProductSelection | null {
  return current;
}
