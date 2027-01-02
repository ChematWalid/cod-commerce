import type { PackagingView } from '@cod/shared';
import { isLow, type Packaging } from '../../domain/packaging/packaging';
import type { PackagingAway, PackagingLinks, Packagings, PackagingUses } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';

export interface PackagingListPorts {
  readonly packagings: Pick<Packagings, 'ofStore'>;
  readonly links: Pick<PackagingLinks, 'ofStore'>;
  readonly uses: Pick<PackagingUses, 'awayOf'>;
}

const NONE_AWAY: PackagingAway = { transit: 0, delivered: 0 };

export class PackagingListService {
  constructor(private readonly ports: PackagingListPorts) {}

  async ofStore(
    store: StoreScope,
    { seesPrices }: { readonly seesPrices: boolean },
  ): Promise<readonly PackagingView[]> {
    const linked = await this.ports.links.ofStore(store);
    const away = await this.ports.uses.awayOf(store);
    return (await this.ports.packagings.ofStore(store)).map((packaging) => ({
      ...viewOf(packaging),
      ...(away.get(packaging.id) ?? NONE_AWAY),
      products: linked.get(packaging.id) ?? [],
      ...(seesPrices ? { price: packaging.unitPrice } : {}),
    }));
  }
}

const viewOf = (packaging: Packaging): Omit<PackagingView, 'products' | 'price' | keyof PackagingAway> => ({
  id: packaging.id,
  name: packaging.name,
  isArchived: packaging.archivedAt !== null,
  available: packaging.availableQty,
  damaged: packaging.damagedQty,
  lowQuantity: packaging.lowQuantity,
  isLow: isLow(packaging),
});
