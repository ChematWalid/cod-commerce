import type { PartitionPolicy } from '@cod/plugin-platform-partitions';
import type { PartitionedTableSchema } from '@cod/shared';
import {
  WALLET_TRANSACTION_PREMAKE_MONTHS,
  WALLET_TRANSACTION_RETAIN_MONTHS,
  WALLET_TRANSACTION_TABLE,
} from '../../domain/constants';

/** The partitioned, append-only ledger, for the servers and test suites that create it. */
export const WALLET_TRANSACTION_SCHEMA: PartitionedTableSchema = {
  table: WALLET_TRANSACTION_TABLE,
  column: 'recordedAt',
  createSql: `CREATE TABLE "wallet_transaction" (
    "businessId" bigint NOT NULL,
    "storeId" bigint,
    "recordedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "id" bigint NOT NULL,
    "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
    "walletId" bigint NOT NULL,
    "type" text NOT NULL,
    "amount" bigint NOT NULL,
    "currency" text NOT NULL,
    "groupId" bigint,
    "codOrderId" bigint,
    "parcelId" bigint,
    "carrierAccountId" bigint,
    "itemType" text,
    "itemId" bigint,
    "itemName" text,
    "quantity" integer,
    "actorId" integer,
    "note" text,
    CONSTRAINT "CHK_wallet_transaction_amount" CHECK ("amount" <> 0),
    PRIMARY KEY ("recordedAt", "id")
  ) PARTITION BY RANGE ("recordedAt");
  CREATE INDEX "IDX_wallet_transaction_business_time" ON "wallet_transaction" ("businessId", "occurredAt", "id");
  CREATE INDEX "IDX_wallet_transaction_balance" ON "wallet_transaction" ("businessId", "walletId") INCLUDE ("amount", "type");
  CREATE FUNCTION wallet_transaction_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    RAISE EXCEPTION 'wallet_transaction is append-only';
  END;
  $$;
  CREATE TRIGGER "wallet_transaction_append_only" BEFORE UPDATE OR DELETE ON "wallet_transaction"
    FOR EACH ROW EXECUTE FUNCTION wallet_transaction_append_only();
  CREATE INDEX "IDX_wallet_transaction_stock_purchase" ON "wallet_transaction" ("businessId", "id") INCLUDE ("occurredAt") WHERE "type" = 'stock-purchase'`,
};

/** Ties each entry to a wallet of its own business and currency; run it once both tables exist. */
export const WALLET_TRANSACTION_WALLET_FK_SQL = `ALTER TABLE "wallet_transaction"
    ADD CONSTRAINT "FK_wallet_transaction_wallet" FOREIGN KEY ("businessId", "walletId", "currency")
    REFERENCES "wallet" ("businessId", "id", "currency")`;

export const walletTransactionPartitionPolicy: PartitionPolicy = {
  table: WALLET_TRANSACTION_TABLE,
  column: 'recordedAt',
  interval: 'month',
  premake: WALLET_TRANSACTION_PREMAKE_MONTHS,
  retain: WALLET_TRANSACTION_RETAIN_MONTHS,
};
