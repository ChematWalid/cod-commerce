import {
  CARRIER_LIMITS,
  type CarrierAdapter,
  type CarrierCapabilities,
  type CarrierField,
  type ParcelActionKind,
} from '@cod/shared';
import { type CarrierCatalogue, carrierSystemOf } from '../domain/catalogue';
import { CarrierAdapterRegistrationError } from '../domain/errors';
import { CARRIER_FIELD_KEY_PATTERN } from '../domain/secret-ref';

/** What a carrier plugin gets: it adds its adapters in `onModuleInit` and never reads the others. */
export interface CarrierAdapterRegistrar {
  /** @throws {CarrierAdapterRegistrationError} for an unlisted or doubled system, a form that cannot be stored or a promise without its method. */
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
  if (field.maxLength > CARRIER_LIMITS.fieldValueMax) {
    return `field "${field.key}" allows more than ${String(CARRIER_LIMITS.fieldValueMax)} characters`;
  }
  return compiles(field.pattern) ? null : `the pattern of field "${field.key}" does not compile`;
}

function compiles(pattern = ''): boolean {
  try {
    return new RegExp(`^(?:${pattern})$`, 'u') instanceof RegExp;
  } catch {
    // The one thing `RegExp` throws is a syntax error, which the caller turns into its own.
    return false;
  }
}

/** The method each capability promises: screens and jobs read the capability, then call the method. */
const METHOD_OF: Partial<Record<keyof CarrierCapabilities, keyof CarrierAdapter>> = {
  notFoundIsProof: 'findParcel',
  polling: 'getStatuses',
  webhook: 'parseWebhook',
  validation: 'validate',
  ownLabel: 'getLabels',
  prices: 'syncPrices',
  undispatch: 'cancel',
};

function assertCapabilities(adapter: CarrierAdapter): void {
  const { system, capabilities } = adapter;
  for (const [capability, method] of Object.entries(METHOD_OF)) {
    // Without an API there is nothing to call to take a parcel back.
    const promised =
      capabilities[capability as keyof CarrierCapabilities] &&
      (capability !== 'undispatch' || capabilities.usesNetwork);
    if (promised && adapter[method] === undefined) {
      throw new CarrierAdapterRegistrationError(`"${system}" says ${capability} but has no ${method}`);
    }
  }
  const { volumetric, volumetricCm3PerKg: divisor = 0 } = capabilities;
  if (volumetric === true && !(Number.isSafeInteger(divisor) && divisor > 0)) {
    throw new CarrierAdapterRegistrationError(`"${system}" bills volume but gives no whole cm³ per kilogram`);
  }
}

function assertForm(form: readonly CarrierField[]): void {
  if (form.length > CARRIER_LIMITS.fields) {
    throw new CarrierAdapterRegistrationError(`the form has more than ${String(CARRIER_LIMITS.fields)} fields`);
  }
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
    const listed = carrierSystemOf(system, this.catalogue);
    if (listed === undefined) throw new CarrierAdapterRegistrationError(`"${system}" is not in the catalogue`);
    if (adapter.capabilities.usesNetwork && listed.rateLimit === null) {
      throw new CarrierAdapterRegistrationError(`"${system}" calls an API but has no rate limit`);
    }
    if (this.adapters.has(system)) throw new CarrierAdapterRegistrationError(`"${system}" is already registered`);
    assertCapabilities(adapter);
    assertForm(form);
    this.adapters.set(system, adapter);
  }

  find(system: string): CarrierAdapter | undefined {
    return this.adapters.get(system);
  }

  systems(): string[] {
    return [...this.adapters.keys()];
  }

  /** The systems whose statuses are read by polling. */
  pollingSystems(): string[] {
    return [...this.adapters.values()].filter(({ capabilities }) => capabilities.polling).map(({ system }) => system);
  }

  /** The most parcels the poll names in one call to `system`; undefined when its adapter sets none. */
  pollBatchOf(system: string): number | undefined {
    return this.adapters.get(system)?.capabilities.pollBatchSize;
  }

  /** The most parcels one job of `kind` names. A cancel is always alone: its answer decides about an order. */
  actionBatchOf(kind: ParcelActionKind, system: string): number {
    const { pollBatchSize = Infinity, validateBatchSize = Infinity } = this.adapters.get(system)?.capabilities ?? {};
    return { undispatch: 1, validate: validateBatchSize, refresh: pollBatchSize }[kind];
  }
}
