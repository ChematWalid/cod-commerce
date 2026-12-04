import { TenantEntity } from '@cod/plugin-tenancy';
import { ORDER_COMMENT_MAX_LENGTH } from '@cod/shared';
import { Check, Column, Entity, Index, PrimaryColumn } from 'typeorm';
import { STORE_REQUIRED_CHECK } from './tenant-checks';

/**
 * The `order_comment` row: a staff comment on one order, soft-deleted. `cod_order` belongs to order-intake, so no
 * foreign key reaches it (D4100); the use case checks the order through the intake reader first.
 */
@Entity('order_comment')
@Check('CHK_order_comment_store', STORE_REQUIRED_CHECK)
@Index(['businessId', 'codOrderId', 'createdAt'])
export class OrderCommentEntity extends TenantEntity {
  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'bigint' })
  codOrderId!: string;

  @Column({ type: 'integer' })
  authorId!: number;

  @Column({ type: 'varchar', length: ORDER_COMMENT_MAX_LENGTH })
  body!: string;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  deletedAt!: Date | null;
}
