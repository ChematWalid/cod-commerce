import type { UnitsInTheWay } from '@cod/shared';
import type { StockGuardTelemetry } from '../domain/ports/stock-guard-telemetry.port';
import type { CountedShelf, StockItemBook, StoreScope } from '../domain/ports/stock-desk.port';
import type { GoodsAtCarriers } from '../domain/ports/stock-reads.port';

export interface StockGuardPorts {
  readonly shelf: Pick<CountedShelf, 'lock' | 'countedAmong' | 'levelsOf'>;
  readonly items: Pick<StockItemBook, 'ofVariants'>;
  readonly goods: GoodsAtCarriers;
  readonly signals: StockGuardTelemetry;
}

type CountedUnits = UnitsInTheWay & { readonly count: number };

type HeldUnits = ReadonlyMap<string, readonly CountedUnits[]>;

const toldTo = (seesUnits: boolean, held: HeldUnits): ReadonlyMap<string, readonly UnitsInTheWay[]> =>
  seesUnits
    ? held
    : new Map([...held].map(([variantId, units]) => [variantId, units.map(({ kind }) => ({ kind, count: null }))]));

export class StockGuardService {
  constructor(private readonly ports: StockGuardPorts) {}

  async unitsInTheWay(
    store: StoreScope,
    variantIds: readonly string[],
    seesUnits: boolean,
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>> {
    const counted = await this.ports.shelf.lock(store.scope, variantIds);
    const held = await this.unitsAmong(store, [...counted]);
    if (held.size > 0) {
      const kinds = new Set([...held.values()].flat().map(({ kind }) => kind));
      this.ports.signals.removalBlocked(store, [...held.keys()], kinds);
    }
    return toldTo(seesUnits, held);
  }

  async unitsOf(
    store: StoreScope,
    variantIds: readonly string[],
    seesUnits: boolean,
  ): Promise<ReadonlyMap<string, readonly UnitsInTheWay[]>> {
    const counted = await this.ports.shelf.countedAmong(store.scope, variantIds);
    return toldTo(seesUnits, await this.unitsAmong(store, [...counted]));
  }

  keptUnderNewOptions(store: StoreScope, variantIds: readonly string[]): void {
    this.ports.signals.keptUnderNewOptions(store, variantIds);
  }

  private async unitsAmong(store: StoreScope, counted: readonly string[]): Promise<HeldUnits> {
    const { shelf, items, goods } = this.ports;
    if (counted.length === 0) return new Map();
    const levels = await shelf.levelsOf(store.scope, counted);
    const damaged = new Map(
      (await items.ofVariants(store, counted)).map(({ variantId, damagedQty }) => [variantId, damagedQty]),
    );
    const withCarrier = await goods.atCarrierOf(store.scope, [store.storeId]);
    return new Map(
      counted
        .map((variantId): [string, readonly CountedUnits[]] => [
          variantId,
          [
            { kind: 'on-shelf', count: levels.get(variantId)?.onHand ?? 0 } as const,
            { kind: 'damaged', count: damaged.get(variantId) ?? 0 } as const,
            { kind: 'held', count: levels.get(variantId)?.allocated ?? 0 } as const,
            { kind: 'with-carrier', count: withCarrier.get(variantId) ?? 0 } as const,
          ].filter(({ count }) => count > 0),
        ])
        .filter(([, units]) => units.length > 0),
    );
  }
}
