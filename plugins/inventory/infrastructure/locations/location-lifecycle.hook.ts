import {
  type OperationContext,
  RequestTenantScope,
  type StoreCreatedEvent,
  StoreNamesService,
  TENANT_LIFECYCLE_REGISTRAR,
  type TenantLifecycleHook,
  type TenantLifecycleRegistrar,
} from '@cod/plugin-tenancy';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { LocationAdminService } from '../../application/locations/location-admin.service';

const requestContextBehind = (ctx: OperationContext): RequestContext => ctx as unknown as RequestContext;

@Injectable()
export class LocationLifecycleHook implements TenantLifecycleHook, OnApplicationBootstrap {
  constructor(
    @Inject(TENANT_LIFECYCLE_REGISTRAR) private readonly registrar: TenantLifecycleRegistrar,
    private readonly storeNames: StoreNamesService,
    private readonly locations: LocationAdminService,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  businessProvisioned(): Promise<void> {
    return Promise.resolve();
  }

  async storeCreated(ctx: OperationContext, { businessId, storeId }: StoreCreatedEvent): Promise<void> {
    const name = (await this.storeNames.namesOf(ctx, businessId)).get(storeId);
    if (name === undefined) throw new Error(`the new store ${storeId} has no name`);
    const scope = new RequestTenantScope(requestContextBehind(ctx), businessId);
    await this.locations.openFirst({ scope, storeId }, name);
  }
}
