import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService } from '@vendure/core';
import type { AdministratorNames } from '../../domain/ports/order-detail.port';
import { actionContextOf } from '../order-store-channels';

/**
 * {@link AdministratorNames} from Vendure's administrators. The ids come from the business's own rows (comments,
 * discounts), so no id of another business is ever asked for.
 */
@Injectable()
export class VendureAdministratorNames implements AdministratorNames {
  constructor(private readonly administrators: AdministratorService) {}

  async namesOf(scope: TenantScope, ids: readonly number[]): Promise<ReadonlyMap<number, string>> {
    const ctx = actionContextOf(scope);
    const found = await Promise.all(ids.map((id) => this.administrators.findOne(ctx, id)));
    const named = found.flatMap((administrator) =>
      administrator === undefined
        ? []
        : [[administrator.id as number, `${administrator.firstName} ${administrator.lastName}`.trim()] as const],
    );
    return new Map(named);
  }
}
