import type { CarrierAdapter, CarrierField } from '@cod/shared';
import { type CarrierCatalogue, carrierSystemOf } from '../domain/catalogue';
import { CarrierAdapterRegistrationError } from '../domain/errors';
import { CARRIER_FIELD_KEY_PATTERN } from '../domain/secret-ref';

/** What a carrier plugin gets: it adds its adapters in `onModuleInit` and never reads the others. */
export interface CarrierAdapterRegistrar {
  /** @throws {CarrierAdapterRegistrationError} for a system registered twice or unlisted, or a form that cannot be stored. */
  register(adapter: CarrierAdapter): void;
}

/** The injection token of the {@link CarrierAdapterRegistrar}. */
export const CARRIER_ADAPTER_REGISTRAR = Symbol('CARRIER_ADAPTER_REGISTRAR');

/** Why `field` cannot be part of a connect form, or null. */
function faultOf(field: CarrierField): string | null {
  if (!CARRIER_FIELD_KEY_PATTERN.test(field.key)) {
    return `field key "${field.key}" does not match ${CARRIER_FIELD_KEY_PATTERN.source}`;
  }
  if (field.kind === 'secret' && field.group !== 'credential') return `secret field "${field.key}" is not a credential`;
  if (field.kind === 'member' && field.group !== 'config') return `member field "${field.key}" is not in the config`;
  return null;
}

function assertForm(form: readonly CarrierField[]): void {
  const seen = new Set<string>();
  for (const field of form) {
    const fault = seen.has(field.key) ? `field "${field.key}" is declared twice` : faultOf(field);
    if (fault !== null) throw new CarrierAdapterRegistrationError(fault);
    seen.add(field.key);
  }
  // The account has one column for the member who delivers.
  if (form.filter((field) => field.kind === 'member').length > 1) {
    throw new CarrierAdapterRegistrationError('the form has more than one member field');
  }
}

/** The adapters by catalogue key (D5101): a system without one is "coming soon". */
export class CarrierAdapterRegistry implements CarrierAdapterRegistrar {
  private readonly adapters = new Map<string, CarrierAdapter>();

  constructor(private readonly catalogue: CarrierCatalogue) {}

  register(adapter: CarrierAdapter): void {
    const { system, form } = adapter;
    if (carrierSystemOf(system, this.catalogue) === undefined) {
      throw new CarrierAdapterRegistrationError(`"${system}" is not in the catalogue`);
    }
    if (this.adapters.has(system)) throw new CarrierAdapterRegistrationError(`"${system}" is already registered`);
    assertForm(form);
    this.adapters.set(system, adapter);
  }

  find(system: string): CarrierAdapter | undefined {
    return this.adapters.get(system);
  }

  /** The systems whose statuses are read by polling. */
  pollingSystems(): string[] {
    return [...this.adapters.values()].filter(({ capabilities }) => capabilities.polling).map(({ system }) => system);
  }
}
