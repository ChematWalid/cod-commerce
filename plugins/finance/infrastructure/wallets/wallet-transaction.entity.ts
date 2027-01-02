import { TenantEntity } from '@cod/plugin-tenancy';
import type { LedgerType, WalletCurrency } from '@cod/shared';
import { Column, Entity, PrimaryColumn } from 'typeorm';
import { WALLET_TRANSACTION_TABLE } from '../../domain/constants';
import type { LedgerItem } from '../../domain/wallets/ledger-types';

@Entity({ name: WALLET_TRANSACTION_TABLE, synchronize: false })
export class WalletTransactionEntity extends TenantEntity {
  @PrimaryColumn({ type: 'timestamptz' })
  recordedAt!: Date;

  @PrimaryColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'timestamptz' })
  occurredAt!: Date;

  @Column({ type: 'bigint' })
  walletId!: string;

  @Column({ type: 'text' })
  type!: LedgerType;

  @Column({ type: 'bigint' })
  amount!: string;

  @Column({ type: 'text' })
  currency!: WalletCurrency;

  @Column({ type: 'bigint', nullable: true })
  groupId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  codOrderId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  parcelId!: string | null;

  @Column({ type: 'bigint', nullable: true })
  carrierAccountId!: string | null;

  @Column({ type: 'text', nullable: true })
  itemType!: LedgerItem['itemType'] | null;

  @Column({ type: 'bigint', nullable: true })
  itemId!: string | null;

  @Column({ type: 'text', nullable: true })
  itemName!: string | null;

  @Column({ type: 'integer', nullable: true })
  quantity!: number | null;

  @Column({ type: 'integer', nullable: true })
  actorId!: number | null;

  @Column({ type: 'text', nullable: true })
  note!: string | null;
}
