import {
  type OperationContext as TenancyOperationContext,
  type StoreCreatedEvent,
  TENANT_LIFECYCLE_REGISTRAR,
  type TenantLifecycleHook,
  type TenantLifecycleRegistrar,
} from '@cod/plugin-tenancy';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { toRequestContext } from '../request-context';
import { OrderChannelProvisioning } from './order-channel-provisioning';

/**
 * Gives every new store's channel its COD order rows inside tenancy's creating transaction (D3407): a failure rolls
 * the store back, so no store can take orders without its delivery method, payment method and discount promotion.
 */
@Injectable()
export class OrderIntakeLifecycleHook implements TenantLifecycleHook, OnApplicationBootstrap {
  constructor(
    @Inject(TENANT_LIFECYCLE_REGISTRAR) private readonly registrar: TenantLifecycleRegistrar,
    private readonly provisioning: OrderChannelProvisioning,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  businessProvisioned(): Promise<void> {
    // Its first store was already created, and got its rows from storeCreated.
    return Promise.resolve();
  }

  async storeCreated(ctx: TenancyOperationContext, event: StoreCreatedEvent): Promise<void> {
    // Tenancy's context brands the same Vendure request context, which carries the creating transaction.
    await this.provisioning.provision(toRequestContext(asOperationContext(ctx)), event.channelId);
  }
}
