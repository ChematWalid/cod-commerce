import { TenantEntity } from '@cod/plugin-tenancy';
import type { StockReason } from '@cod/shared';
import { Column, Entity, PrimaryColumn } from 'typeorm';
import { INVENTORY_MOVEMENT_TABLE } from '../domain/constants';
import type { CountedShipment } from '../domain/count-basis';
import type { StockBucket, StockDirection } from '../domain/movement-types';
import { CORE_ID_COLUMN } from './core-id.column';

@Entity({ name: INVENTORY_MOVEMENT_TABLE, synchronize: false })
export class InventoryMovementEntity extends TenantEntity {
  @PrimaryColumn({ type: 'timestamptz' })
  recordedAt!: Date;

  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  variantId!: string | null;

  @Column({ ...CORE_ID_COLUMN, nullable: true })
  productId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  packagingId!: string | null;

  @Column({ type: 'text' })
  itemName!: string;

  @Column({ type: 'text', nullable: true })
  itemSku!: string | null;

  @Column({ type: 'text' })
  bucket!: StockBucket;

  @Column({ type: 'text' })
  direction!: StockDirection;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ type: 'text' })
  reason!: StockReason;

  @Column({ type: 'integer', nullable: true })
  unitCost!: number | null;

  @Column({ type: 'integer', nullable: true })
  previousUnitCost!: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  costFilledAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'bigint', nullable: true })
  codOrderId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  returnId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  endId!: string | null;

  @Column({ type: 'boolean', default: false })
  isAlreadyPaid!: boolean;

  @Column({ type: 'bigint', nullable: true })
  locationId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  closedLocationId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  transferId!: string | null;

  @Column({ type: 'jsonb', nullable: true })
  countedShipments!: readonly CountedShipment[] | null;

  @Column({ type: 'integer', nullable: true })
  shelfCounts!: number | null;

  @Column({ type: 'bigint', nullable: true })
  correctsMovementId!: string | null;

  @Column({ type: 'integer', nullable: true })
  correctedUnits!: number | null;
}
