import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService } from '@vendure/core';
import type { ActingAdministratorPort } from '../domain/ports/order-comment-store.port';
import { actionContextOf } from './order-store-channels';
import { administratorIdOf } from './settings-activity.adapter';

/** {@link ActingAdministratorPort}: the administrator behind the request's session. */
@Injectable()
export class ActingAdministrator implements ActingAdministratorPort {
  constructor(private readonly administrators: AdministratorService) {}

  async idOf(scope: TenantScope): Promise<number> {
    const id = await administratorIdOf(this.administrators, actionContextOf(scope));
    if (id === null) throw new Error('An order action needs an administrator');
    return id;
  }
}
