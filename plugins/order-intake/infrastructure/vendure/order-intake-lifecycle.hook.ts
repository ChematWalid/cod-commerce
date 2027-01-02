import {
  type OperationContext as TenancyOperationContext,
  RequestTenantScope,
  type StoreChangedEvent,
  type StoreCreatedEvent,
  TENANT_LIFECYCLE_REGISTRAR,
  type TenantLifecycleHook,
  type TenantLifecycleRegistrar,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { UNFINISHED_ORDER_STATES } from '@cod/shared';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { In } from 'typeorm';
import { StoreHasOpenOrdersError } from '../../domain/errors';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { CodOrderEntity } from '../cod-order.entity';
import { toRequestContext } from '../request-context';
import { OrderChannelProvisioning } from './order-channel-provisioning';

@Injectable()
export class OrderIntakeLifecycleHook implements TenantLifecycleHook, OnApplicationBootstrap {
  private readonly orders: Pick<TenantRepository<CodOrderEntity>, 'count'>;

  constructor(
    @Inject(TENANT_LIFECYCLE_REGISTRAR) private readonly registrar: TenantLifecycleRegistrar,
    private readonly provisioning: OrderChannelProvisioning,
    repositories: TenantRepositoryFactory,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  async storeCreated(ctx: TenancyOperationContext, event: StoreCreatedEvent): Promise<void> {
    await this.provisioning.provision(toRequestContext(asOperationContext(ctx)), event.channelId);
  }

  async storeChanged(ctx: TenancyOperationContext, { businessId, storeId, change }: StoreChangedEvent): Promise<void> {
    if (change !== 'status') return;
    const scope = new RequestTenantScope(toRequestContext(asOperationContext(ctx)), businessId);
    const open = await this.orders.count(scope, { storeId, status: In([...UNFINISHED_ORDER_STATES]) });
    if (open > 0) throw new StoreHasOpenOrdersError();
  }
}
