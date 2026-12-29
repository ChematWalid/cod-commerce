import { Inject } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { RETURNED_STOCK_REGISTRAR, type ReturnedStockRegistrar, ReturnsPlugin } from '../../index';

@VendurePlugin({ imports: [PluginCommonModule, ReturnsPlugin] })
export class UncountedStockPlugin {
  constructor(@Inject(RETURNED_STOCK_REGISTRAR) private readonly registrar: ReturnedStockRegistrar) {}

  onModuleInit(): void {
    this.registrar.register({
      processed: () => Promise.resolve(),
      reversed: () => Promise.resolve(),
      refusalOf: () => Promise.resolve(null),
      foundOf: () => Promise.resolve(new Map()),
    });
  }
}
