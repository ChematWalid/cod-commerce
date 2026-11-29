import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import {
  ABANDONED_STATUS,
  type AbandonedCapture,
  type AbandonedConversion,
  type AbandonedStatus,
  CONVERTED_STATUS,
} from '../domain/abandoned-checkout';
import type { IntakeScope } from '../domain/intake';
import type { AbandonedCheckoutWriter, AbandonedConversionPort } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { AbandonedCheckoutEntity } from './abandoned-checkout.entity';
import { toRequestContext } from './request-context';

/*
 * The two raw statements of this file (a `RAW_DATA_ACCESS_FILES` entry), each bound to the scope's business and store.
 * `TenantRepository.insert` cannot say `ON CONFLICT`, and a send racing another send or the order's conversion would
 * otherwise hit the unique index. Both update only an `abandoned` row, so a converted row is never reopened (D3466).
 * A conflicting insert discards the snowflake id it was given; ids are not a sequence, so nothing reads the gap.
 */

const INSERT_ROW =
  'INSERT INTO "abandoned_checkout" ("id", "businessId", "storeId", "deviceId", "phoneE164", "customerName", ' +
  '"wilayaCode", "communeOns", "address", "stopdesk", "items", "fbp", "status", "convertedOrderId", "createdAt", ' +
  '"updatedAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15) ' +
  'ON CONFLICT ("businessId", "storeId", "deviceId", "phoneE164") DO UPDATE SET ';

const ONLY_ABANDONED = `WHERE "abandoned_checkout"."status" = '${ABANDONED_STATUS}'`;

/** A send: the form's fields replace the row's while it is still abandoned. */
const UPSERT_SEND_SQL =
  INSERT_ROW +
  '"customerName" = EXCLUDED."customerName", "wilayaCode" = EXCLUDED."wilayaCode", ' +
  '"communeOns" = EXCLUDED."communeOns", "address" = EXCLUDED."address", "stopdesk" = EXCLUDED."stopdesk", ' +
  '"items" = EXCLUDED."items", "fbp" = EXCLUDED."fbp", "updatedAt" = EXCLUDED."updatedAt" ' +
  ONLY_ABANDONED;

/**
 * A conversion: an abandoned row turns converted; with no row, a minimal converted row is inserted (device, phone,
 * order and times, the rest blank, D3471), which a later send then leaves alone.
 */
const UPSERT_CONVERSION_SQL =
  INSERT_ROW +
  '"status" = EXCLUDED."status", "convertedOrderId" = EXCLUDED."convertedOrderId", ' +
  '"updatedAt" = EXCLUDED."updatedAt" ' +
  ONLY_ABANDONED;

/**
 * What a minimal converted row holds besides its key: empty values in the NOT NULL columns, never the buyer's form,
 * which `cod_order` already keeps; such a row is never listed (the list shows `abandoned` rows only).
 */
const BLANK_FORM: Omit<AbandonedCapture, 'deviceId' | 'phoneE164'> = {
  customerName: '',
  wilayaCode: '',
  communeOns: 0,
  address: null,
  stopdesk: false,
  items: [],
  fbp: null,
};

/** One row's write: the capture, its status, the converting order and when. */
interface RowWrite {
  readonly capture: AbandonedCapture;
  readonly status: AbandonedStatus;
  readonly convertedOrderId: string | null;
  readonly at: Date;
}

/** {@link AbandonedCheckoutWriter} and {@link AbandonedConversionPort} as one Postgres upsert each. */
@Injectable()
export class PgAbandonedCheckoutWriter implements AbandonedCheckoutWriter, AbandonedConversionPort {
  constructor(
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {}

  upsert(ctx: OperationContext, scope: IntakeScope, capture: AbandonedCapture, at: Date): Promise<void> {
    const write = { capture, status: ABANDONED_STATUS, convertedOrderId: null, at };
    return this.run(ctx, UPSERT_SEND_SQL, this.parametersOf(scope, write));
  }

  markConverted(ctx: OperationContext, scope: IntakeScope, conversion: AbandonedConversion): Promise<void> {
    const { deviceId, phoneE164, codOrderId, at } = conversion;
    const capture = { ...BLANK_FORM, deviceId, phoneE164 };
    const write = { capture, status: CONVERTED_STATUS, convertedOrderId: codOrderId, at };
    return this.run(ctx, UPSERT_CONVERSION_SQL, this.parametersOf(scope, write));
  }

  private async run(ctx: OperationContext, statement: string, parameters: readonly unknown[]): Promise<void> {
    await this.connection
      .getRepository(toRequestContext(ctx), AbandonedCheckoutEntity)
      .query(statement, [...parameters]);
  }

  private parametersOf(scope: IntakeScope, { capture, status, convertedOrderId, at }: RowWrite): readonly unknown[] {
    return [
      this.ids.next(),
      scope.businessId,
      scope.storeId,
      capture.deviceId,
      capture.phoneE164,
      capture.customerName,
      capture.wilayaCode,
      capture.communeOns,
      capture.address,
      capture.stopdesk,
      JSON.stringify(capture.items),
      capture.fbp,
      status,
      convertedOrderId,
      at,
    ];
  }
}
