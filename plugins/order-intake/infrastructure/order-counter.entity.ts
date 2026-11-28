import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { CodOrderStatus } from '../domain/rows';
import { STORE_REQUIRED_CHECK } from './store-required';

/**
 * The `order_counter` row: how many orders of one store sit in one status, bumped by a narrow upsert in the intake
 * transaction (D3405). `(businessId, storeId, status)` is the natural key, as a unique index: `TenantEntity` declares
 * `businessId` and `storeId` as plain columns, which a subclass cannot turn into primary ones, so the row keeps an id
 * like every other tenant table (D3432).
 */
@Entity('order_counter')
@Check('CHK_order_counter_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'storeId', 'status'], { unique: true })
export class OrderCounterEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  status!: CodOrderStatus;

  @Column({ type: 'integer', default: 0 })
  count!: number;
}
