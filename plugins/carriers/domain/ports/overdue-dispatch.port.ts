import type { BusinessId } from '@cod/shared';

export interface OverdueParcel {
  readonly id: string;
  readonly businessId: BusinessId;
  readonly since: Date;
}

export interface OverdueQuery {
  readonly now: Date;
  readonly after?: OverdueParcel | undefined;
  readonly limit: number;
}

export interface OverdueParcels {
  overdue(query: OverdueQuery): Promise<readonly OverdueParcel[]>;
}
