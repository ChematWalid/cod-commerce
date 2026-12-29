import type { PlacedStock } from '../../domain/locations/placed-units';
import type { VariantTermsReader } from '../../domain/ports/placed-moves.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';
import type { LocationBook } from './location-book.service';

export interface OriginStockPorts {
  readonly book: Pick<LocationBook, 'atPlace'>;
  readonly terms: VariantTermsReader;
}

export class OriginStock {
  constructor(private readonly ports: OriginStockPorts) {}

  async of(store: StoreScope, variantIds: Iterable<string>): Promise<PlacedStock> {
    const terms = await this.ports.terms.termsOf(store.scope, [...new Set(variantIds)]);
    const strict = [...terms].filter(([, { isCounted, sellsWhenOut }]) => isCounted && !sellsWhenOut);
    const strictVariantIds = new Set(strict.map(([variantId]) => variantId));
    if (strictVariantIds.size === 0) return { atPlace: new Map(), strictVariantIds };
    return { atPlace: await this.ports.book.atPlace(store, [...strictVariantIds]), strictVariantIds };
  }
}
