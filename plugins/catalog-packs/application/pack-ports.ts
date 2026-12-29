import type { CatalogProductsPort, PackProductsPort } from '../domain/ports/catalog-products.port';
import type { PackLockPort } from '../domain/ports/pack-lock.port';
import type { PackSignalsPort } from '../domain/ports/pack-signals.port';
import type { PackRepositoryPort } from '../domain/ports/pack-repository.port';
import type { TransactionPort } from '../domain/ports/transaction.port';

/** Every port the pack use cases run on, injected as one bundle. */
export interface PackPorts {
  readonly packs: PackRepositoryPort;
  readonly catalog: CatalogProductsPort;
  readonly transaction: TransactionPort;
  readonly lock: PackLockPort;
}

export interface PackRecomputePorts extends Omit<PackPorts, 'catalog'> {
  readonly catalog: PackProductsPort;
  readonly signals: Pick<PackSignalsPort, 'unavailable'>;
}
