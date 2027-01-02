import type { PackagingLinks, PackagingUses } from '../../domain/ports/packaging.port';
import type { StoreScope } from '../../domain/ports/stock-desk.port';

export interface PackagingChooserPorts {
  readonly uses: Pick<PackagingUses, 'orderSentBy' | 'want'>;
  readonly links: Pick<PackagingLinks, 'forGoodsOf'>;
}

export class PackagingChooser {
  constructor(private readonly ports: PackagingChooserPorts) {}

  async choose(store: StoreScope, fulfilmentId: string): Promise<void> {
    const { uses, links } = this.ports;
    const codOrderId = await uses.orderSentBy(store, fulfilmentId);
    if (codOrderId !== null) await uses.want(store, codOrderId, await links.forGoodsOf(store, codOrderId));
  }
}
