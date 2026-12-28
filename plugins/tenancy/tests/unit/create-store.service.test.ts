import { toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CreateStoreService } from '../../application/create-store.service';
import type { Business } from '../../domain/business';
import {
  BusinessNotFoundError,
  LanguagesNotConfiguredError,
  SubdomainInvalidError,
  SubdomainTakenError,
  UnsupportedStoreLanguageError,
} from '../../domain/errors';
import type { AssetAccessPort } from '../../domain/ports/asset-access.port';
import { asOperationContext } from '../../domain/ports/operation-context';
import type { TenantLifecycleHook } from '../../domain/ports/tenant-lifecycle.port';
import {
  FakeChannelProvisioner,
  InMemoryPlatformStore,
  openAssets,
  inlineTransaction,
  journalingTransaction,
  RecordingHostInvalidator,
  noLifecycle,
  SequentialIdGenerator,
} from '../fakes/fakes';

const ctx = asOperationContext({});
const NOW = new Date('2026-11-08T10:00:00Z');
const BUSINESS_ID = toSnowflake('100');
const INPUT = { name: 'Atlas', subdomain: 'atlas', language: 'ar' };

const business: Business = {
  id: BUSINESS_ID,
  name: 'Atlas SARL',
  logoAssetId: null,
  onboardingState: {},
  ownerAdministratorId: null,
  sellerId: 7,
  ownerRoleId: 8,
  planId: null,
  status: 'active',
  createdAt: NOW,
};

describe('CreateStoreService', () => {
  let provisioner: FakeChannelProvisioner;
  let platform: InMemoryPlatformStore;
  let hosts: RecordingHostInvalidator;

  const serviceWith = (
    channels: FakeChannelProvisioner,
    assets: AssetAccessPort = openAssets,
    lifecycle: TenantLifecycleHook = noLifecycle,
  ): CreateStoreService =>
    new CreateStoreService(
      {
        channels,
        platform,
        transaction: inlineTransaction,
        ids: new SequentialIdGenerator('500'),
        assets,
        lifecycle,
        clock: () => NOW,
      },
      hosts,
    );

  beforeEach(() => {
    hosts = new RecordingHostInvalidator();
    provisioner = new FakeChannelProvisioner();
    platform = new InMemoryPlatformStore();
    platform.businesses.set(BUSINESS_ID, business);
  });

  it('returns the store as the lifecycle hooks left it, such as its default fee group (D3111)', async () => {
    // Arrange
    const group = toSnowflake('900');
    const linking: TenantLifecycleHook = {
      businessProvisioned: () => Promise.resolve(),
      storeCreated: (_ctx, event) => {
        platform.patchStore(event.storeId, { defaultDeliveryFeeGroupId: group });
        return Promise.resolve();
      },
    };

    // Act
    const store = await serviceWith(provisioner, openAssets, linking).create(ctx, BUSINESS_ID, INPUT);

    // Assert
    expect(store.defaultDeliveryFeeGroupId).toBe(group);
  });

  it('asks for a channel with the seller and language of the business', async () => {
    // Act
    const store = await serviceWith(provisioner).create(ctx, BUSINESS_ID, INPUT);

    // Assert
    expect(provisioner.channels).toEqual([{ sellerId: 7, language: 'ar' }]);
    expect(provisioner.roleAssignments).toEqual([{ roleId: 8, channelId: 91 }]);
    expect(store).toMatchObject({
      id: '500',
      businessId: BUSINESS_ID,
      storeId: '500',
      channelId: 91,
      sellerId: 7,
      name: 'Atlas',
      description: '',
      subdomain: 'atlas',
      language: 'ar',
      showAddressField: true,
      soldOutBehavior: 'keep',
      status: 'active',
    });
    expect(platform.stores).toEqual([store]);
  });

  it("makes one stock location on the new store's own channel and keeps its id on the store row (D6103)", async () => {
    const store = await serviceWith(provisioner).create(ctx, BUSINESS_ID, INPUT);

    expect(provisioner.stockLocations).toEqual([{ channelId: store.channelId, name: 'Atlas' }]);
    expect(store.stockLocationId).toBe(301);
    expect(platform.stores[0]?.stockLocationId).toBe(301);
  });

  it("shares the chosen logo with the new store's channel, so the store's own channel holds it", async () => {
    // Arrange
    const shared: { assetId: number; channelId: number }[] = [];
    const recording: AssetAccessPort = {
      ...openAssets,
      shareWithChannel: (_ctx, assetId, channelId) => {
        shared.push({ assetId, channelId });
        return Promise.resolve();
      },
    };

    // Act
    const store = await serviceWith(provisioner, recording).create(ctx, BUSINESS_ID, { ...INPUT, logoAssetId: 42 });

    // Assert
    expect(store.logoAssetId).toBe(42);
    expect(shared).toEqual([{ assetId: 42, channelId: store.channelId }]);
  });

  it('shares no asset when the store opens without a logo', async () => {
    // Arrange
    const recording: AssetAccessPort = {
      ...openAssets,
      shareWithChannel: () => Promise.reject(new Error('no logo, nothing to share')),
    };

    // Act
    const store = await serviceWith(provisioner, recording).create(ctx, BUSINESS_ID, INPUT);

    // Assert
    expect(store.logoAssetId).toBeNull();
  });

  it('stores the subdomain in lowercase', async () => {
    // Act
    const store = await serviceWith(provisioner).create(ctx, BUSINESS_ID, { ...INPUT, subdomain: ' AtLas ' });

    // Assert
    expect(store.subdomain).toBe('atlas');
  });

  it.each(['www', 'a', 'not valid'])('refuses the subdomain "%s" before any provisioning', async (subdomain) => {
    // Act
    const creating = serviceWith(provisioner).create(ctx, BUSINESS_ID, { ...INPUT, subdomain });

    // Assert
    await expect(creating).rejects.toBeInstanceOf(SubdomainInvalidError);
    expect(provisioner.calls).toBe(0);
  });

  it('refuses a subdomain another store holds', async () => {
    // Arrange
    await serviceWith(provisioner).create(ctx, BUSINESS_ID, INPUT);
    const callsAfterFirst = provisioner.calls;

    // Act
    const creating = serviceWith(provisioner).create(ctx, BUSINESS_ID, INPUT);

    // Assert
    await expect(creating).rejects.toBeInstanceOf(SubdomainTakenError);
    expect(provisioner.calls).toBe(callsAfterFirst);
  });

  it('refuses when a platform language is missing from the global settings', async () => {
    // Arrange
    const channels = new FakeChannelProvisioner(['en']);

    // Act
    const creating = serviceWith(channels).create(ctx, BUSINESS_ID, { ...INPUT, language: 'en' });

    // Assert
    await expect(creating).rejects.toBeInstanceOf(LanguagesNotConfiguredError);
    expect(channels.calls).toBe(0);
  });

  it('refuses a language the platform does not offer', async () => {
    // Act
    const creating = serviceWith(provisioner).create(ctx, BUSINESS_ID, { ...INPUT, language: 'de' });

    // Assert
    await expect(creating).rejects.toBeInstanceOf(UnsupportedStoreLanguageError);
    expect(provisioner.calls).toBe(0);
  });

  it('refuses an unknown business', async () => {
    // Act
    const creating = serviceWith(provisioner).create(ctx, toSnowflake('999'), INPUT);

    // Assert
    await expect(creating).rejects.toBeInstanceOf(BusinessNotFoundError);
    expect(provisioner.calls).toBe(0);
  });

  it('forgets any cached host of the new subdomain once the store is created (TEN-2)', async () => {
    // Act
    const store = await serviceWith(provisioner).create(ctx, BUSINESS_ID, INPUT);

    // Assert
    expect(hosts.changes).toEqual([{ storeId: store.id, subdomains: ['atlas'] }]);
  });

  it('forgets no host when the store could not be created', async () => {
    // Arrange
    platform.businesses.clear();

    // Act
    await serviceWith(provisioner)
      .create(ctx, BUSINESS_ID, INPUT)
      .catch(() => undefined);

    // Assert
    expect(hosts.changes).toEqual([]);
  });

  it('forgets the host only after the store transaction committed', async () => {
    // Arrange
    const journal: string[] = [];
    const service = new CreateStoreService(
      {
        channels: provisioner,
        platform,
        transaction: journalingTransaction(journal),
        ids: new SequentialIdGenerator('500'),
        assets: openAssets,
        lifecycle: noLifecycle,
        clock: () => NOW,
      },
      new RecordingHostInvalidator(journal),
    );

    // Act
    await service.create(ctx, BUSINESS_ID, INPUT);

    // Assert
    expect(journal).toEqual(['begin', 'commit', 'invalidate']);
  });
});
