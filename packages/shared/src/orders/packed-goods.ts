interface LineOf<Goods> {
  readonly components: readonly Goods[];
}

export const hasPackedGoods = ({ components }: LineOf<unknown>): boolean => components.length > 0;

/** Each line and, after it, the products packed in it. */
export const linesAndPackedGoodsOf = <Goods>(lines: readonly (Goods & LineOf<Goods>)[]): readonly Goods[] =>
  lines.flatMap((line): readonly Goods[] => [line, ...line.components]);

/** What a line puts in the parcel: the products of a pack instead of the pack. */
export const goodsToPackOf = <Goods>(line: Goods & LineOf<Goods>): readonly Goods[] =>
  hasPackedGoods(line) ? line.components : [line];
