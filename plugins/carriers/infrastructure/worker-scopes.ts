import { RequestTenantScope } from '@cod/plugin-tenancy';
import type { BusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';

/**
 * The scope of a business for work no request asked for (a job, the reconciler): an admin context with nobody signed
 * in, on no store's channel. What acts on one store's order puts itself on that store's channel (`ORDER_DISPATCH`).
 */
@Injectable()
export class CarrierWorkerScopes {
  constructor(private readonly contexts: RequestContextService) {}

  async of(businessId: BusinessId): Promise<RequestTenantScope> {
    return new RequestTenantScope(await this.contexts.create({ apiType: 'admin' }), businessId);
  }
}
