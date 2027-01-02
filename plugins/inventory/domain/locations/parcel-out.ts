export interface ParcelOut {
  readonly fulfilmentId: string;
  readonly shelfCounts: Readonly<Record<string, number>>;
  readonly endedAt?: Readonly<Record<string, number>>;
}
