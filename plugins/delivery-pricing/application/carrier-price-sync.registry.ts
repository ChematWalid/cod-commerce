import type { CarrierRate, Snowflake } from '@cod/shared';
import type { CarrierPriceSyncPort } from '../domain/ports/carrier-price-sync.port';
import type { OperationContext } from '../domain/ports/operation-context';
import type { VolumetricRule } from '../domain/quote';
import type { StoreScope } from '../domain/store-scope';

/** What the carriers plugin gets: it adds its one port and never reads this one. */
export interface CarrierPriceSyncRegistrar {
  /** @throws Error when a port is already registered: one plugin routes every carrier (D5116). */
  register(port: CarrierPriceSyncPort): void;
}

/** Whichever port is registered; until one is, no prices (a sync changes nothing, D3136), account or volumetric rule. */
export class CarrierPriceSyncRegistry implements CarrierPriceSyncRegistrar, CarrierPriceSyncPort {
  private port: CarrierPriceSyncPort | undefined;

  register(port: CarrierPriceSyncPort): void {
    if (this.port !== undefined) throw new Error('A carrier price sync port is already registered');
    this.port = port;
  }

  ratesFor(
    ctx: OperationContext,
    scope: StoreScope,
    carrierId: Snowflake | null,
  ): Promise<readonly CarrierRate[] | null> {
    return this.port?.ratesFor(ctx, scope, carrierId) ?? Promise.resolve(null);
  }

  holdsAccount(ctx: OperationContext, scope: StoreScope, carrierId: Snowflake): Promise<boolean> {
    return this.port?.holdsAccount(ctx, scope, carrierId) ?? Promise.resolve(false);
  }

  volumetricRuleOf(ctx: OperationContext, scope: StoreScope, carrierId: Snowflake): Promise<VolumetricRule | null> {
    return this.port?.volumetricRuleOf(ctx, scope, carrierId) ?? Promise.resolve(null);
  }
}
