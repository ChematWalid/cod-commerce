import { GlobalFlag } from '@vendure/common/lib/generated-types';
import { EntityDuplicator, Product, ProductVariantService, type RuntimeVendureConfig } from '@vendure/core';

export function configureUncountedProductCopies(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const { entityOptions } = config;
  entityOptions.entityDuplicators = entityOptions.entityDuplicators.map((duplicator: EntityDuplicator) =>
    duplicator.canDuplicate(Product.name) ? withUncountedCopies(duplicator) : duplicator,
  );
  return config;
}

function withUncountedCopies(original: EntityDuplicator): EntityDuplicator {
  const { code, description, args, forEntities, requiresPermission } = original;
  let variants: ProductVariantService;
  return new EntityDuplicator({
    ...{ code, description, args, forEntities, requiresPermission },
    init: async (injector) => {
      await original.init(injector);
      variants = injector.get(ProductVariantService);
    },
    duplicate: async ({ ctx, entityName, id, args: values }) => {
      const passed = Object.entries(values).map(([name, value]) => ({ name, value: String(value) }));
      const copy = await original.duplicate({ ctx, entityName, id, args: passed });
      const { items } = await variants.getVariantsByProductId(ctx, copy.id);
      await variants.update(
        ctx,
        items.map((variant) => ({ id: variant.id, trackInventory: GlobalFlag.FALSE })),
      );
      return copy;
    },
  });
}
