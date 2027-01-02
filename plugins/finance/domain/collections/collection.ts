import type { CollectionDifferenceView } from '@cod/shared';
import type { CoveredOrder } from './coverage';

export interface CollectionAmounts {
  readonly coveredAmount: number;
  readonly charges: number;
  readonly expectedAmount: number;
  readonly receivedAmount: number;
  readonly difference: number;
}

export interface Collection extends CollectionAmounts {
  readonly id: string;
  readonly carrierAccountId: string;
  readonly walletId: string | null;
  readonly lines: readonly CollectionDifferenceView[];
  readonly orderCount: number;
  readonly startDate: Date | null;
  readonly endDate: Date | null;
  readonly isOpeningBalance: boolean;
  readonly note: string | null;
  readonly actorId: string | null;
  readonly occurredAt: Date;
  readonly createdAt: Date;
  readonly undoneAt: Date | null;
  readonly undoneById: string | null;
  readonly undoNote: string | null;
}

export interface NewCollection extends CollectionAmounts {
  readonly carrierAccountId: string;
  readonly walletId: string | null;
  readonly orders: readonly CoveredOrder[];
  readonly lines: readonly CollectionDifferenceView[];
  readonly unpaidOrderIds: ReadonlySet<string>;
  readonly isOpeningBalance: boolean;
  readonly note?: string;
  readonly actorId?: number;
  readonly occurredAt: Date;
  readonly createdAt: Date;
}
