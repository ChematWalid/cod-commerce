import {
  type OperationContext,
  RequestTenantScope,
  type StoreChangedEvent,
  TENANT_LIFECYCLE_REGISTRAR,
  type TenantLifecycleHook,
  type TenantLifecycleRegistrar,
} from '@cod/plugin-tenancy';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { StoreAwaitsParcelAnswerError } from '../domain/errors';
import { ParcelRepository } from './parcel.repository';

@Injectable()
export class ArchivedStoreHook implements TenantLifecycleHook, OnApplicationBootstrap {
  constructor(
    @Inject(TENANT_LIFECYCLE_REGISTRAR) private readonly registrar: TenantLifecycleRegistrar,
    @Inject(ParcelRepository) private readonly parcels: Pick<ParcelRepository, 'isUnsettledIn'>,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  businessProvisioned(): Promise<void> {
    return Promise.resolve();
  }

  storeCreated(): Promise<void> {
    return Promise.resolve();
  }

  async storeChanged(ctx: OperationContext, { businessId, storeId, change }: StoreChangedEvent): Promise<void> {
    if (change !== 'status') return;
    const scope = new RequestTenantScope(ctx as unknown as RequestContext, businessId);
    if (await this.parcels.isUnsettledIn(scope, storeId)) throw new StoreAwaitsParcelAnswerError();
  }
}
