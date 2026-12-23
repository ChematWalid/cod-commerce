import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';

/** The name of each of the business's carrier accounts. */
export type CarrierNamesOf = (
  scope: TenantScope,
  accountIds: readonly string[],
) => Promise<ReadonlyMap<string, string>>;

/**
 * Where the deliveries export gets carrier names: order-ops cannot import carriers, so tracking registers the read on
 * bootstrap (pattern of the ban capability). Until then the column is empty.
 */
@Injectable()
export class ExportCarrierNames {
  private read: CarrierNamesOf = () => Promise.resolve(new Map());

  register(read: CarrierNamesOf): void {
    this.read = read;
  }

  of(scope: TenantScope, accountIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return this.read(scope, accountIds);
  }
}
