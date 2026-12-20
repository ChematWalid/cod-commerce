/** A list that counts how often its values are read, to show a rule's needles are prepared once, not per order. */
export function countedList<T>(values: readonly T[]): { readonly list: T[]; readonly reads: () => number } {
  let reads = 0;
  const list = new Proxy([...values], {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/u.test(key)) reads += 1;
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  return { list, reads: () => reads };
}
