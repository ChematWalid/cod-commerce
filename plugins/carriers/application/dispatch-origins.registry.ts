import type { CountedSinceView, DispatchOriginView, ReroutedUnits, TenantScope, UnitsBackOutcome } from '@cod/shared';
import type { DispatchOrigins, OriginsFound } from '../domain/ports/dispatch-origins.port';
import type { StockOrder } from '../domain/ports/stock-availability.port';

export interface DispatchOriginsRegistrar {
  register(origins: DispatchOrigins): void;
}

export const DISPATCH_ORIGINS_REGISTRAR = Symbol('DISPATCH_ORIGINS_REGISTRAR');

export class RegisteredDispatchOrigins implements DispatchOrigins, DispatchOriginsRegistrar {
  private origins: DispatchOrigins | undefined;

  register(origins: DispatchOrigins): void {
    if (this.origins !== undefined) throw new Error('The origins of dispatches are already registered');
    this.origins = origins;
  }

  async resolve(
    scope: TenantScope,
    orders: readonly StockOrder[],
    requested: string | undefined,
  ): Promise<OriginsFound> {
    if (this.origins !== undefined) return this.origins.resolve(scope, orders, requested);
    return requested === undefined ? new Map() : 'unknownLocation';
  }

  async remember(...asked: Parameters<DispatchOrigins['remember']>): Promise<void> {
    await this.origins?.remember(...asked);
  }

  async originOf(...asked: Parameters<DispatchOrigins['originOf']>): Promise<string | null> {
    return (await this.origins?.originOf(...asked)) ?? null;
  }

  async wentOut(...out: Parameters<DispatchOrigins['wentOut']>): Promise<void> {
    await this.origins?.wentOut(...out);
  }

  async keepCounted(...found: Parameters<DispatchOrigins['keepCounted']>): Promise<readonly string[]> {
    return (await this.origins?.keepCounted(...found)) ?? [];
  }

  async goneForGood(...gone: Parameters<DispatchOrigins['goneForGood']>): Promise<void> {
    await this.origins?.goneForGood(...gone);
  }

  async countedSince(...asked: Parameters<DispatchOrigins['countedSince']>): Promise<readonly CountedSinceView[]> {
    return (await this.origins?.countedSince(...asked)) ?? [];
  }

  async backOnShelf(...back: Parameters<DispatchOrigins['backOnShelf']>): Promise<UnitsBackOutcome> {
    return (await this.origins?.backOnShelf(...back)) ?? { kind: 'settled', products: [] };
  }

  async openAt(
    ...asked: Parameters<DispatchOrigins['openAt']>
  ): Promise<ReadonlyMap<string, readonly DispatchOriginView[]>> {
    return (await this.origins?.openAt(...asked)) ?? new Map();
  }

  async reroutedOf(...asked: Parameters<DispatchOrigins['reroutedOf']>): Promise<ReroutedUnits | null> {
    return (await this.origins?.reroutedOf(...asked)) ?? null;
  }
}
