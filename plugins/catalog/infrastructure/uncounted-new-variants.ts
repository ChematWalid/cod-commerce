import { GlobalFlag } from '@vendure/common/lib/generated-types';
import { ProductVariant, type RuntimeVendureConfig } from '@vendure/core';
import { type EntitySubscriberInterface, EventSubscriber, type InsertEvent } from 'typeorm';

@EventSubscriber()
export class UncountedNewVariants implements EntitySubscriberInterface<ProductVariant> {
  listenTo(): typeof ProductVariant {
    return ProductVariant;
  }

  beforeInsert({ entity }: InsertEvent<ProductVariant>): void {
    entity.trackInventory = GlobalFlag.FALSE;
  }
}

export function configureUncountedNewVariants(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const { dbConnectionOptions } = config;
  const registered = Object.values(dbConnectionOptions.subscribers ?? []);
  config.dbConnectionOptions = { ...dbConnectionOptions, subscribers: [...registered, UncountedNewVariants] };
  return config;
}
