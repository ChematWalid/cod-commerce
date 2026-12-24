import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { CarrierAccountRepository } from './carrier-account.repository';
import { CarrierProductEntity } from './carrier-product.entity';

/** The business's `carrier_product` rows through `TenantRepository` (ADR 0002), of its own accounts only. */
@Injectable()
export class CarrierProductRepository {
  private readonly products: TenantRepository<CarrierProductEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly accounts: CarrierAccountRepository,
  ) {
    this.products = repositories.for(CarrierProductEntity);
  }

  /** The carrier's id by variant id, or null when the business has no such account. */
  async idsOf(
    scope: TenantScope,
    carrierAccountId: string,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, string> | null> {
    if ((await this.accounts.find(scope, carrierAccountId)) === null) return null;
    const rows = await this.products.find(scope, { where: { carrierAccountId, variantId: In([...variantIds]) } });
    return new Map(rows.map((row) => [row.variantId, row.carrierProductId]));
  }

  /** Adds the id unless the variant has one, and answers the stored one; null when the business has no such account. */
  async save(
    scope: TenantScope,
    {
      carrierAccountId,
      variantId,
      carrierProductId,
    }: Pick<CarrierProductEntity, 'carrierAccountId' | 'variantId' | 'carrierProductId'>,
  ): Promise<string | null> {
    if ((await this.accounts.find(scope, carrierAccountId)) === null) return null;
    const row = { carrierAccountId, variantId, carrierProductId, storeId: null, createdAt: new Date() };
    await this.products.insertAbsent(scope, [{ ...row, id: this.ids.next() }]);
    return (await this.products.findOne(scope, { carrierAccountId, variantId }))?.carrierProductId ?? null;
  }

  /** Forgets an account's ids; joins the scope's transaction. */
  async removeAll(scope: TenantScope, carrierAccountId: string): Promise<void> {
    await this.products.delete(scope, { carrierAccountId });
  }
}
