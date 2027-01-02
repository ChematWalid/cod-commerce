import {
  type OperationContext,
  RequestTenantScope,
  type StoreChangedEvent,
  TENANT_LIFECYCLE_REGISTRAR,
  type TenantLifecycleHook,
  type TenantLifecycleRegistrar,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { In } from 'typeorm';
import { RETURNS_IN_PROGRESS } from '../domain/constants';
import { StoreHasOpenReturnsError } from '../domain/errors';
import { ReturnRecordEntity } from './return-record.entity';

@Injectable()
export class ArchivedStoreHook implements TenantLifecycleHook, OnApplicationBootstrap {
  private readonly returns: Pick<TenantRepository<ReturnRecordEntity>, 'count'>;

  constructor(
    @Inject(TENANT_LIFECYCLE_REGISTRAR) private readonly registrar: TenantLifecycleRegistrar,
    repositories: TenantRepositoryFactory,
  ) {
    this.returns = repositories.for(ReturnRecordEntity);
  }

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  async storeChanged(ctx: OperationContext, { businessId, storeId, change }: StoreChangedEvent): Promise<void> {
    if (change !== 'status') return;
    const scope = new RequestTenantScope(ctx as unknown as RequestContext, businessId);
    const open = await this.returns.count(scope, { storeId, state: In([...RETURNS_IN_PROGRESS]) });
    if (open > 0) throw new StoreHasOpenReturnsError();
  }
}
