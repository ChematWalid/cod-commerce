import type { CarrierCatalogueView, CarrierSystemView } from '@cod/shared';
import type { CarrierCatalogue, CarrierSystem } from '../domain/catalogue';
import type { CarrierAdapterRegistry } from './adapter-registry';

/** The catalogue as merchants see it: the data, with each system's status read from the registry (D5102). */
export class CarrierCatalogueService {
  constructor(
    private readonly catalogue: CarrierCatalogue,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  /** Every family and system; an available one carries its connect form and capabilities. */
  view(): CarrierCatalogueView {
    return {
      families: this.catalogue.families.map(({ key, names, systems }) => ({
        key,
        names,
        systems: systems.map((system) => this.systemView(system)),
      })),
    };
  }

  private systemView({ key, names }: CarrierSystem): CarrierSystemView {
    const adapter = this.adapters.find(key);
    if (adapter === undefined) return { key, names, status: 'coming_soon' };
    return { key, names, status: 'available', form: adapter.form, capabilities: adapter.capabilities };
  }
}
