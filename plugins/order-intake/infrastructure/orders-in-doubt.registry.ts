import { Injectable } from '@nestjs/common';

/** The `cod_order` ids of the business `businessIdSql` names whose parcel is in doubt, as one uncorrelated select. */
export type OrdersInDoubtSql = (businessIdSql: string) => string;

const NO_ORDERS: OrdersInDoubtSql = () => 'SELECT CAST(NULL AS bigint) WHERE FALSE';

/** Where the plugin that owns the parcels registers which orders have one in doubt, for the order list (D6144). */
@Injectable()
export class OrdersInDoubtRegistry {
  private registered: OrdersInDoubtSql | undefined;

  register(select: OrdersInDoubtSql): void {
    if (this.registered !== undefined) throw new Error('The orders in doubt are already registered');
    this.registered = select;
  }

  idsSql(businessIdSql: string): string {
    return (this.registered ?? NO_ORDERS)(businessIdSql);
  }
}
