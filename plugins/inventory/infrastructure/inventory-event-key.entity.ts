import { TenantEntity } from '@cod/plugin-tenancy';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';

@Entity('inventory_event_key')
@Check('CHK_inventory_event_key_store', '"storeId" IS NOT NULL')
@Check('CHK_inventory_event_key_body', `("eventKey" LIKE 'request:%') = ("bodyHash" IS NOT NULL)`)
@Index('inventory_event_key_once', ['businessId', 'eventKey'], { unique: true })
export class InventoryEventKeyEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'text' })
  eventKey!: string;

  @Column({ type: 'text', nullable: true })
  bodyHash?: string | null;

  @Column({ type: 'timestamptz' })
  receivedAt!: Date;
}
