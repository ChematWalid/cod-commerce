import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { RequestTenantScope, TenancyPlugin, type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toBusinessId, toSnowflake } from '@cod/shared';
import { createPluginTestEnvironment, loadPluginTestDbConfig, PLUGIN_TEST_INITIAL_DATA } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CarriersPlugin } from '../../carriers.plugin';
import { CarrierAccountEntity } from '../../infrastructure/carrier-account.entity';
import { CarrierAccountRepository, type NewCarrierAccount } from '../../infrastructure/carrier-account.repository';
import { DispatchBatchRepository } from '../../infrastructure/dispatch-batch.repository';
import { ParcelEntity } from '../../infrastructure/parcel.entity';
import { type NewParcel, ParcelRepository } from '../../infrastructure/parcel.repository';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';
const BOOT_TIMEOUT_MS = 240_000;
const BUSINESS_A = '9610001';
const BUSINESS_B = '9610002';
const ACCOUNT = '77';
const TRACKING = '#00000042';

const { server } = createPluginTestEnvironment({
  plugins: [
    RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
    TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId: 961 }),
    CarriersPlugin,
  ],
  db: loadPluginTestDbConfig(process.env),
});

const scopeOf = async (business: string): Promise<RequestTenantScope> =>
  new RequestTenantScope(
    await server.app.get(RequestContextService).create({ apiType: 'admin' }),
    toBusinessId(business),
  );

const accounts = (): CarrierAccountRepository => server.app.get(CarrierAccountRepository);
const batches = (): DispatchBatchRepository => server.app.get(DispatchBatchRepository);
const parcels = (): ParcelRepository => server.app.get(ParcelRepository);
const parcelRows = (): TenantRepository<ParcelEntity> => server.app.get(TenantRepositoryFactory).for(ParcelEntity);

const accountDraft = (webhookKey: string): NewCarrierAccount => ({
  system: 'private-courier',
  name: 'Our driver',
  autoValidate: false,
  writeOpeningNote: true,
  openingAllowed: true,
  overweightAllowanceKg: null,
  overweightRate: null,
  volumetricAllowance: null,
  config: { member: '12' },
  assigneeId: '12',
  webhookKey,
});

const parcelDraft = (codOrderId: string): NewParcel => ({
  storeId: '5',
  codOrderId,
  orderId: '31',
  carrierAccountId: ACCOUNT,
  batchId: '9',
  reference: `ref-${codOrderId}`,
  openingAllowed: true,
});

beforeAll(async () => {
  await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
}, BOOT_TIMEOUT_MS);

afterAll(async () => {
  await server.destroy();
});

describe('carrier account repository (D5105)', () => {
  it('saves a business-wide active account and hides it from another business', async () => {
    // Arrange
    const scopeA = await scopeOf(BUSINESS_A);

    // Act
    const id = await accounts().insert(scopeA, accountDraft('key-a'));

    // Assert
    expect(await accounts().find(scopeA, id)).toMatchObject({
      ...accountDraft('key-a'),
      storeId: null,
      status: 'active',
      credentialsVersion: 0,
      returnFeeHome: null,
      returnFeeDesk: null,
    });
    expect(await accounts().find(await scopeOf(BUSINESS_B), id)).toBeNull();
    expect(await accounts().find(scopeA, 'x1')).toBeNull();
  });

  it('no longer finds a soft-deleted account', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const id = await accounts().insert(scope, accountDraft('key-deleted'));

    // Act
    await server.app
      .get(TenantRepositoryFactory)
      .for(CarrierAccountEntity)
      .update(scope, { id }, { deletedAt: new Date() });

    // Assert
    expect(await accounts().find(scope, id)).toBeNull();
  });

  it('refuses a webhook key another business already has, and a status outside the closed set', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_B);
    const id = await accounts().insert(scope, accountDraft('key-b'));

    // Act
    const taken = accounts().insert(await scopeOf(BUSINESS_A), accountDraft('key-b'));
    const unknownStatus = server.app
      .get(TenantRepositoryFactory)
      .for(CarrierAccountEntity)
      .update(scope, { id }, { status: 'paused' as never });

    // Assert
    await expect(taken).rejects.toThrow('carrier_account_webhook_key');
    await expect(unknownStatus).rejects.toThrow('CHK_carrier_account_status');
  });
});

describe('dispatch batch repository (D5109)', () => {
  it('keeps the preflight failures and parcel ids, and hides the batch from another business', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const batch = {
      carrierAccountId: ACCOUNT,
      requestedById: '3',
      preflightFailures: [{ codOrderId: toSnowflake('8'), reason: 'notConfirmed' as const, detail: null }],
      parcelIds: ['9007199254740993'],
    };

    // Act
    const id = await batches().insert(scope, batch);

    // Assert
    expect(await batches().find(scope, id)).toMatchObject({ ...batch, storeId: null });
    expect(await batches().find(await scopeOf(BUSINESS_B), id)).toBeNull();
  });
});

describe('parcel repository (D5108, D5109, D5120)', () => {
  it('opens a dispatching parcel that no call has touched, and hides it from another business', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);

    // Act
    const id = await parcels().insert(scope, parcelDraft('100'));

    // Assert
    expect(await parcels().find(scope, id)).toMatchObject({
      ...parcelDraft('100'),
      state: 'dispatching',
      attempts: 0,
      trackingNumber: null,
      callStartedAt: null,
      claimedUntil: null,
      nextAttemptAt: null,
    });
    expect(await parcels().find(await scopeOf(BUSINESS_B), id)).toBeNull();
  });

  it('refuses a second live parcel of an order, and allows one after the first failed', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const first = await parcels().insert(scope, parcelDraft('200'));

    // Act
    const whileLive = parcels().insert(scope, parcelDraft('200'));
    await expect(whileLive).rejects.toThrow('parcel_live_order');
    await parcelRows().update(scope, { id: first }, { state: 'failed', reason: 'carrierRejected' });
    const second = await parcels().insert(scope, parcelDraft('200'));

    // Assert
    expect(await parcels().find(scope, second)).toMatchObject({ codOrderId: '200', state: 'dispatching' });
  });

  it('lets a failed parcel keep a tracking number a live one takes, and refuses it to a second live one', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const failed = await parcels().insert(scope, parcelDraft('300'));
    await parcelRows().update(scope, { id: failed }, { state: 'failed', trackingNumber: TRACKING });
    const live = await parcels().insert(scope, parcelDraft('300'));
    const other = await parcels().insert(scope, parcelDraft('301'));

    // Act
    await parcelRows().update(scope, { id: live }, { state: 'dispatched', trackingNumber: TRACKING });
    const secondLive = parcelRows().update(scope, { id: other }, { trackingNumber: TRACKING });

    // Assert
    await expect(secondLive).rejects.toThrow('parcel_live_tracking');
    expect(await parcels().find(scope, live)).toMatchObject({ state: 'dispatched', trackingNumber: TRACKING });
  });

  it('lets two businesses hold the same order id and tracking number', async () => {
    // Arrange
    const ids: (string | null | undefined)[] = [];

    // Act
    for (const business of [BUSINESS_A, BUSINESS_B]) {
      const scope = await scopeOf(business);
      const id = await parcels().insert(scope, parcelDraft('400'));
      await parcelRows().update(scope, { id }, { state: 'dispatched', trackingNumber: '#00000400' });
      ids.push((await parcels().find(scope, id))?.trackingNumber);
    }

    // Assert
    expect(ids).toEqual(['#00000400', '#00000400']);
  });

  it('refuses a state outside the closed set', async () => {
    // Arrange
    const scope = await scopeOf(BUSINESS_A);
    const id = await parcels().insert(scope, parcelDraft('500'));

    // Act
    const unknownState = parcelRows().update(scope, { id }, { state: 'lost' as never });

    // Assert
    await expect(unknownState).rejects.toThrow('CHK_parcel_state');
  });
});
