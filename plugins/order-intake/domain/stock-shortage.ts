export interface OrderedStock {
  readonly needed: number;
  readonly unheld: number;
  readonly onShelf: number;
  readonly sellable: number;
}

/** The units missing before an order's goods can leave: what a dispatch refuses and what its check says beforehand. */
export const unitsMissingToLeave = ({ needed, unheld, onShelf, sellable }: OrderedStock): number =>
  Math.max(0, needed - onShelf, unheld === 0 ? 0 : unheld - sellable);
