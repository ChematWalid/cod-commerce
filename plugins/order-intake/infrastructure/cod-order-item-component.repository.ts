import {
  RequestTenantScope,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { NewCodOrderItemComponent } from '../domain/order-goods';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderComponentStore } from '../domain/ports/order-goods.port';
import { CodOrderItemComponentEntity } from './cod-order-item-component.entity';
import type { CodOrderItemEntity } from './cod-order-item.entity';
import { toRequestContext } from './request-context';
import { VariantNamesReader } from './vendure/variant-names.reader';

@Injectable()
export class CodOrderItemComponentRepository implements OrderComponentStore {
  private readonly components: TenantRepository<CodOrderItemComponentEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly names: VariantNamesReader,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.components = repositories.for(CodOrderItemComponentEntity);
  }

  async insert(ctx: OperationContext, components: readonly NewCodOrderItemComponent[]): Promise<void> {
    if (components.length === 0) return;
    const request = toRequestContext(ctx);
    const nameOf = await this.names.of(
      request,
      components.map(({ variantId }) => variantId),
    );
    for (const component of components) {
      const scope = new RequestTenantScope(request, toBusinessId(component.businessId));
      const variantName = nameOf(component.variantId);
      await this.components.insert(scope, { ...component, variantName, id: this.ids.next() });
    }
  }

  async withComponents<Item extends Pick<CodOrderItemEntity, 'id'>>(
    scope: TenantScope,
    items: readonly Item[],
  ): Promise<readonly (Item & { readonly components: readonly CodOrderItemComponentEntity[] })[]> {
    if (items.length === 0) return [];
    const components = await this.components.find(scope, {
      where: { itemId: In(items.map(({ id }) => id)) },
      order: { itemId: 'ASC', variantId: 'ASC' },
    });
    return items.map((item) => ({ ...item, components: components.filter(({ itemId }) => itemId === item.id) }));
  }
}
