import type { CarrierCatalogueView, CarrierField, CarrierNames } from '@cod/shared';

/** What the connect form needs of an available system. */
export interface FormSystem {
  readonly key: string;
  readonly names: CarrierNames;
  readonly fields: readonly CarrierField[];
  /** Whether parcels can wait to be validated, so "validate on dispatch" means something. */
  readonly validation: boolean;
  /** Whether the carrier bills by volume, so the volumetric allowance applies. */
  readonly volumetric: boolean;
  /** Whether the carrier sends status updates to an address of ours. */
  readonly webhook: boolean;
  /** Whether an account can be saved though no parcel can be sent with it yet. */
  readonly connectOnly: boolean;
}

/** A name of the catalogue or of a form label in the dashboard's language. */
export const nameIn = (names: CarrierNames, locale: string): string =>
  names[locale.split(/[-_]/)[0] === 'ar' ? 'ar' : 'en'];

const systemOf = (catalogue: CarrierCatalogueView | undefined, key: string) =>
  catalogue?.families.flatMap((family) => family.systems).find((system) => system.key === key);

/** The system's name; its key while the catalogue does not hold it. */
export function systemNameOf(catalogue: CarrierCatalogueView | undefined, key: string, locale: string): string {
  const system = systemOf(catalogue, key);
  return system === undefined ? key : nameIn(system.names, locale);
}

/** The system with its connect form, or null when it is coming soon or unknown. */
export function availableSystemOf(catalogue: CarrierCatalogueView | undefined, key: string): FormSystem | null {
  const system = systemOf(catalogue, key);
  if (system?.status !== 'available') return null;
  const { names, form, capabilities } = system;
  return {
    key: system.key,
    names,
    fields: form,
    validation: capabilities.validation,
    volumetric: capabilities.volumetric === true,
    webhook: capabilities.webhook,
    connectOnly: capabilities.connectOnly === true,
  };
}
