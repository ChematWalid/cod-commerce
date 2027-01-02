import type {
  CarrierAccountView,
  CarrierCall,
  CarrierCapabilities,
  ParcelInput,
  ParcelOutcome,
  ParcelRejection,
} from '@cod/shared';
import { FakeCarrier } from './fake-carrier';

/** What the carrier has under one reference. */
export interface CarrierParcel {
  readonly input: ParcelInput;
  readonly trackingNumber: string;
}

/** One create, as the carrier handles it; `make` puts the parcel in the carrier's books and answers the yes. */
export type CreateScript = (input: ParcelInput, make: (over?: object) => ParcelOutcome) => Promise<ParcelOutcome>;

/**
 * The three kinds of carrier B1 tells apart, by the catalogue system each stands in for. A system whose real adapter
 * runs in one of these suites would be registered twice, so `idempotent` takes one no plugin builds.
 */
export const DISPATCH_FAKES = { finds: 'noest', idempotent: 'goupex', neither: 'zimou' } as const;
export type DispatchFake = keyof typeof DISPATCH_FAKES;

let lastNumber = 0;

/** A carrier that keeps real books: `parcels` is what the merchant would pay for, `creates` how often it was asked. */
export class DispatchingCarrier extends FakeCarrier {
  override readonly system: string;
  readonly creates: ParcelInput[] = [];
  readonly parcels: CarrierParcel[] = [];
  readonly tokens: string[] = [];
  /** What the next creates do, in order; a plain yes once it is empty. */
  readonly script: CreateScript[] = [];
  finds = 0;
  onFind: (reference: string) => Promise<void> = () => Promise.resolve();
  findParcel?: (account: CarrierAccountView, reference: string, call: CarrierCall) => Promise<ParcelOutcome | null>;

  constructor(kind: DispatchFake, capabilities: Partial<CarrierCapabilities> = {}) {
    super({ capabilities: { idempotentReference: kind === 'idempotent', ...capabilities } });
    this.system = DISPATCH_FAKES[kind];
    if (kind !== 'finds') return;
    this.findParcel = async (_account, reference) => {
      this.finds += 1;
      await this.onFind(reference);
      const found = this.held(reference);
      return found === undefined ? null : yes(reference, found.trackingNumber);
    };
  }

  // The base refuses every create, which its return type says.
  override createParcels = (async (account: CarrierAccountView, inputs: readonly ParcelInput[]) => {
    this.tokens.push(account.credentials['token'] ?? '');
    const outcomes: ParcelOutcome[] = [];
    for (const input of inputs) {
      this.creates.push(input);
      const step = this.script.shift() ?? ((_input, make) => Promise.resolve(make()));
      outcomes.push(await step(input, (over) => this.make(input, over)));
    }
    return outcomes;
  }) as unknown as FakeCarrier['createParcels'];

  private held(reference: string): CarrierParcel | undefined {
    return this.parcels.find(({ input }) => input.reference === reference);
  }

  private make(input: ParcelInput, over: object = {}): ParcelOutcome {
    const known = this.capabilities.idempotentReference ? this.held(input.reference) : undefined;
    if (known !== undefined) return yes(input.reference, known.trackingNumber);
    lastNumber += 1;
    const trackingNumber = `T-${String(lastNumber)}`;
    this.parcels.push({ input, trackingNumber });
    return { ...yes(input.reference, trackingNumber), ...over } as ParcelOutcome;
  }
}

const yes = (reference: string, trackingNumber: string): ParcelOutcome => ({
  kind: 'accepted',
  reference,
  trackingNumber,
  carrierParcelId: null,
  awaitingValidation: false,
});

/** Refuses one create for `reason`. */
export const refusing =
  (reason: ParcelRejection['reason'], detail: string | null = null): CreateScript =>
  ({ reference }) =>
    Promise.resolve({ kind: 'rejected', reference, reason, detail });

/** Throws `error` before anything is made. */
export const failing =
  (error: Error): CreateScript =>
  () =>
    Promise.reject(error);

/** Makes the parcel, then throws `error`: the answer was lost on the way. */
export const losing =
  (error: Error): CreateScript =>
  (_input, make) => {
    make();
    return Promise.reject(error);
  };

/** Makes the parcel and answers something else than a clean yes. */
export const answering =
  (over: object): CreateScript =>
  (_input, make) =>
    Promise.resolve(make(over));
