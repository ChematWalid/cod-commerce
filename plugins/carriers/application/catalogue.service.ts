import type { CarrierCatalogueView, CarrierSystemView, TenantScope } from '@cod/shared';
import type { CarrierCatalogue, CarrierSystem } from '../domain/catalogue';
import type { ExperimentalGate } from '../domain/ports/experimental-gate.port';
import type { CarrierAdapterRegistry } from './adapter-registry';

/** The catalogue as merchants see it: the data, with each system's status read from the registry (D5102). */
export class CarrierCatalogueService {
  constructor(
    private readonly catalogue: CarrierCatalogue,
    private readonly adapters: CarrierAdapterRegistry,
    private readonly experimental: ExperimentalGate,
  ) {}

  /** Every family and system as the scope's business sees it; an available one carries its connect form and capabilities. */
  async view(scope: TenantScope): Promise<CarrierCatalogueView> {
    const isOpen = await this.experimental.isOpen(scope);
    return {
      families: this.catalogue.families.map(({ key, names, systems }) => ({
        key,
        names,
        systems: systems.map((system) => this.systemView(system, isOpen)),
      })),
    };
  }

  private systemView({ key, names }: CarrierSystem, isOpen: boolean): CarrierSystemView {
    const adapter = this.adapters.find(key);
    if (adapter === undefined || (adapter.experimental === true && !isOpen))
      return { key, names, status: 'coming_soon' };
    return { key, names, status: 'available', form: adapter.form, capabilities: adapter.capabilities };
  }
}
