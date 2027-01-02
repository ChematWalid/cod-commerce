export interface GoodsToName {
  readonly label: string;
  readonly quantity: number;
}

export interface GoodsTextLimit {
  readonly max: number;
  readonly joiner: string;
  readonly cut: (text: string, max: number) => string;
}

/** The goods as one text of at most `max` characters: whole products, then `+N` for those left out. */
export function goodsTextWithin(goods: readonly GoodsToName[], { max, joiner, cut }: GoodsTextLimit): string {
  const isWithin = (text: string): boolean => cut(text, max) === text;
  const [first] = goods;
  if (first === undefined) return '';
  const leftOut = (count: number): string => (count === 0 ? '' : `${joiner}+${String(count)}`);
  const entries = goods.map(({ label, quantity }) => `${label} x${String(quantity)}`);
  for (let shown = entries.length; shown > 0; shown -= 1) {
    const text = entries.slice(0, shown).join(joiner) + leftOut(entries.length - shown);
    if (isWithin(text)) return text;
  }
  const afterName = ` x${String(first.quantity)}${leftOut(entries.length - 1)}`;
  return isWithin(afterName) ? `${cut(first.label, max - afterName.length)}${afterName}` : '';
}
