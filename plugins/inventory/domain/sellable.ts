export interface SellableChange {
  readonly before: number;
  readonly after: number;
}

export const flipsSoldOut = ({ before, after }: SellableChange): boolean => before > 0 !== after > 0;
