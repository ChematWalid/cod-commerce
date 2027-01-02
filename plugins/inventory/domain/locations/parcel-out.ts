export interface ParcelOut {
  readonly fulfilmentId: string;
  readonly shelfCounts: Readonly<Record<string, number>>;
}
