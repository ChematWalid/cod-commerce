import { SettingsGate } from '@cod/plugin-order-ops';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import type { SettingsWriteGate } from '../application/gates';

/** {@link SettingsWriteGate} over order-ops' settings gate (D4401, B1): one tested rule for business-wide settings. */
@Injectable()
export class OrderOpsSettingsWriteGate implements SettingsWriteGate<RequestContext> {
  constructor(private readonly gate: SettingsGate) {}

  write<T>(ctx: RequestContext, work: (scope: TenantScope) => Promise<T>): Promise<T> {
    return this.gate.write(ctx, work);
  }
}
