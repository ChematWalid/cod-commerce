import { TenantEntity } from '@cod/plugin-tenancy';
import { getMetadataArgsStorage } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { CarriersPlugin } from '../../carriers.plugin';
import { CarrierAccountEntity } from '../../infrastructure/carrier-account.entity';
import { CarrierProductEntity } from '../../infrastructure/carrier-product.entity';
import { CARRIERS_ENTITIES } from '../../infrastructure/carriers-entities';
import { DispatchBatchEntity } from '../../infrastructure/dispatch-batch.entity';
import { ParcelActionEntity } from '../../infrastructure/parcel-action.entity';
import { ParcelEntity } from '../../infrastructure/parcel.entity';

type EntityClass = abstract new (...args: never[]) => object;

const LIVE = `"state" IN ('dispatching', 'dispatched')`;

const checksOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .checks.filter((check) => check.target === entity)
    .map((check) => [check.name, check.expression])
    .sort();

const indexesOf = (entity: EntityClass): unknown[] =>
  getMetadataArgsStorage()
    .indices.filter((index) => index.target === entity)
    .map(({ name, columns, unique, where }) => ({ name, columns, unique: unique ?? false, where }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

describe('carriers entities', () => {
  it('registers five tenant tables with the plugin', () => {
    // Act
    const registered = Reflect.getMetadata('entities', CarriersPlugin) as unknown;

    // Assert
    expect(registered).toEqual(CARRIERS_ENTITIES);
    expect(CARRIERS_ENTITIES).toEqual([
      CarrierAccountEntity,
      DispatchBatchEntity,
      ParcelEntity,
      ParcelActionEntity,
      CarrierProductEntity,
    ]);
    for (const entity of CARRIERS_ENTITIES) expect(entity.prototype).toBeInstanceOf(TenantEntity);
  });

  it('keeps accounts and batches business-wide and parcels store-owned, with closed state sets (D5105, D5108)', () => {
    // Assert
    expect(checksOf(CarrierAccountEntity)).toEqual([
      ['CHK_carrier_account_business', '"storeId" IS NULL'],
      ['CHK_carrier_account_silence', '("silentSince" IS NULL) = ("unansweredAt" IS NULL)'],
      ['CHK_carrier_account_status', `"status" IN ('active', 'auth_failed')`],
    ]);
    expect(checksOf(DispatchBatchEntity)).toEqual([['CHK_dispatch_batch_business', '"storeId" IS NULL']]);
    expect(checksOf(CarrierProductEntity)).toEqual([['CHK_carrier_product_business', '"storeId" IS NULL']]);
    expect(checksOf(ParcelEntity)).toEqual([
      ['CHK_parcel_handled', '"handledAt" IS NULL OR ("foundNumber" IS NOT NULL AND "ownOrderId" IS NULL)'],
      ['CHK_parcel_never_sent', '("neverSentAt" IS NULL) = ("neverSentBy" IS NULL)'],
      ['CHK_parcel_never_sent_by', `"neverSentBy" IN ('carrier', 'member')`],
      ['CHK_parcel_own_order', '"ownOrderId" IS NULL OR "foundNumber" IS NOT NULL'],
      ['CHK_parcel_state', `"state" IN ('dispatching', 'dispatched', 'failed', 'undispatched')`],
      ['CHK_parcel_store', '"storeId" IS NOT NULL'],
    ]);
    expect(checksOf(ParcelActionEntity)).toEqual([
      ['CHK_parcel_action_kind', `"kind" IN ('undispatch', 'validate', 'refresh')`],
      ['CHK_parcel_action_status', `"status" IN ('open', 'done', 'refused', 'failed')`],
      ['CHK_parcel_action_store', '"storeId" IS NOT NULL'],
    ]);
  });

  it('names every index, and lets only live parcels hold an order or a tracking number (D5109, D5120)', () => {
    // Assert
    expect(indexesOf(CarrierAccountEntity)).toEqual([
      { name: 'carrier_account_webhook_key', columns: ['webhookKey'], unique: true, where: undefined },
    ]);
    expect(indexesOf(ParcelEntity)).toEqual([
      { name: 'parcel_dispatching', columns: ['state', 'stateAt'], unique: false, where: `"state" = 'dispatching'` },
      {
        name: 'parcel_disputed',
        columns: ['businessId', 'carrierAccountId'],
        unique: false,
        where: '"disputedAt" IS NOT NULL',
      },
      { name: 'parcel_live_order', columns: ['businessId', 'codOrderId'], unique: true, where: LIVE },
      {
        name: 'parcel_live_tracking',
        columns: ['businessId', 'carrierAccountId', 'trackingNumber'],
        unique: true,
        where: LIVE,
      },
      {
        name: 'parcel_next_check',
        columns: ['businessId', 'carrierAccountId', 'nextCheckAt'],
        unique: false,
        where: `"state" = 'dispatched' AND "carrierDeletedAt" IS NULL AND "checksStoppedAt" IS NULL`,
      },
      { name: 'parcel_order', columns: ['businessId', 'codOrderId'], unique: false, where: undefined },
      {
        name: 'parcel_own_order',
        columns: ['businessId', 'ownOrderId'],
        unique: true,
        where: '"ownOrderId" IS NOT NULL',
      },
      {
        name: 'parcel_scope',
        columns: ['businessId', 'storeId', 'codOrderId', 'id'],
        unique: true,
        where: undefined,
      },
      {
        name: 'parcel_unconfirmed',
        columns: ['businessId', 'carrierAccountId', 'lookupAt'],
        unique: false,
        where: `"state" = 'failed' AND "callStartedAt" IS NOT NULL AND "trackingNumber" IS NULL`,
      },
    ]);
  });

  it('keeps one product of a variant per account (P5.S6)', () => {
    // Assert
    expect(indexesOf(CarrierProductEntity)).toEqual([
      {
        name: 'carrier_product_variant',
        columns: ['businessId', 'carrierAccountId', 'variantId'],
        unique: true,
        where: undefined,
      },
    ]);
  });

  it('lets a parcel have one open change and one open refresh (D5206)', () => {
    // Assert
    const parcel = ['businessId', 'parcelId'];
    expect(indexesOf(ParcelActionEntity)).toEqual([
      { name: 'parcel_action_batch', columns: ['businessId', 'batchId'], unique: false, where: undefined },
      { name: 'parcel_action_open', columns: ['createdAt', 'groupId'], unique: false, where: `"status" = 'open'` },
      {
        name: 'parcel_action_open_change',
        columns: parcel,
        unique: true,
        where: `"status" = 'open' AND "kind" <> 'refresh'`,
      },
      {
        name: 'parcel_action_open_refresh',
        columns: parcel,
        unique: true,
        where: `"status" = 'open' AND "kind" = 'refresh'`,
      },
    ]);
  });
});
