import { asOperationContext, VendureActorDirectory } from '@cod/plugin-rbac/member-access';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { AdministratorNames } from '../../domain/ports/order-detail.port';
import { actionContextOf } from '../order-store-channels';

/** The names of a business's members, removed ones too, whatever the reader's own permissions. */
@Injectable()
export class VendureAdministratorNames implements AdministratorNames {
  private readonly directory: VendureActorDirectory;

  constructor(connection: TransactionalConnection) {
    this.directory = new VendureActorDirectory(connection);
  }

  namesOf(scope: TenantScope, ids: readonly number[]): Promise<ReadonlyMap<number, string>> {
    if (ids.length === 0) return Promise.resolve(new Map());
    return this.directory.namesOf(asOperationContext(actionContextOf(scope)), scope, ids);
  }
}
