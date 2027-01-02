import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { loginStampOf } from '../domain/login-stamp';
import { CarrierAccountRepository } from './carrier-account.repository';
import { CarrierProductEntity } from './carrier-product.entity';
import { TenantScopedTransactions } from './tenant-scoped-transactions';

type MadeProduct = Pick<CarrierProductEntity, 'carrierAccountId' | 'variantId' | 'carrierProductId'> & {
  readonly loginStamp: string | undefined;
};

/** The business's `carrier_product` rows through `TenantRepository` (ADR 0002), of its own accounts only. */
@Injectable()
export class CarrierProductRepository {
  private readonly products: TenantRepository<CarrierProductEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly accounts: CarrierAccountRepository,
    private readonly transactions: TenantScopedTransactions,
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

  save(
    scope: TenantScope,
    { carrierAccountId, variantId, carrierProductId, loginStamp }: MadeProduct,
  ): Promise<string | null> {
    return this.transactions.run(scope, async (tx) => {
      const [account] = await this.accounts.shareAll(tx, [carrierAccountId]);
      if (account === undefined) return null;
      if (loginStampOf(account) !== loginStamp) return carrierProductId;
      const row = { carrierAccountId, variantId, carrierProductId, storeId: null, createdAt: new Date() };
      await this.products.insertAbsent(tx, [{ ...row, id: this.ids.next() }]);
      return (await this.products.findOne(tx, { carrierAccountId, variantId }))?.carrierProductId ?? null;
    });
  }

  /** Forgets an account's ids; joins the scope's transaction. */
  async removeAll(scope: TenantScope, carrierAccountId: string): Promise<void> {
    await this.products.delete(scope, { carrierAccountId });
  }
}
