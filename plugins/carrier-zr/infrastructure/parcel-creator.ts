import { randomUUID } from 'node:crypto';
import type { AdapterOperation, CarrierApi, CreateGate } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  CarrierAuthError,
  type CarrierCall,
  carrierJsonOf,
  CarrierRateLimitedError,
  DomainError,
  type ParcelInput,
  type ParcelOutcome,
} from '@cod/shared';
import { REJECTION_DETAILS as D, STATE_NAMES } from '../domain/constants';
import { bulkAnswerOf, type CreateVerdict, exchangeAnswer, verdictOf, verdictOfCode } from '../domain/create-answer';
import { accepted, rejected } from '../domain/outcomes';
import { payloadOf, type ZrParcel } from '../domain/parcel-payload';
import { isSuccess, problemTitleOf } from '../domain/problems';
import type { Destinations } from './destinations';
import type { ParcelReader } from './parcel-reader';

/** What {@link ParcelCreator} works with. */
export interface ParcelCreatorOptions {
  readonly api: CarrierApi;
  /** For bulk creates, which the carrier counts apart: the same login at a slower pace. */
  readonly createApi: CarrierApi;
  readonly destinations: Destinations;
  readonly reader: ParcelReader;
  readonly gate: CreateGate;
  /** The most the carrier collects for one parcel, whole DZD. */
  readonly maxCollect: number;
}

/** A parcel ready to send; `originalId` is the carrier's id of the one it is exchanged for. */
interface Ready {
  readonly payload: ZrParcel;
  readonly originalId: string | null;
}
type Exchange = Ready & { readonly originalId: string };

/** The errors that say the carrier did nothing and stop the whole call: they are for the account, not one parcel. */
const isAboutAccount = (error: unknown): boolean =>
  error instanceof CarrierAuthError || error instanceof CarrierRateLimitedError;

const isExchange = (ready: Ready): ready is Exchange => ready.originalId !== null;

/**
 * Makes parcels at the carrier. Plain ones go by the bulk create, even when there is one: it alone answers the tracking
 * number and says by a documented code that a reference exists already. Whatever is not surely a no is left out of the
 * answer, so no unclear one makes a second parcel.
 */
export class ParcelCreator {
  constructor(private readonly options: ParcelCreatorOptions) {}

  /** The outcomes of `parcels`; one that is missing may have been made. */
  async create(
    account: CarrierAccountView,
    parcels: readonly ParcelInput[],
    call: CarrierCall,
  ): Promise<readonly ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    const ready: Ready[] = [];
    // One at a time: they share the carrier's lists, which the first one fetches.
    for (const parcel of parcels) {
      const prepared = await this.prepare(account, parcel, call);
      if ('payload' in prepared) ready.push(prepared);
      else outcomes.push(prepared);
    }
    const plain = ready.filter((parcel) => !isExchange(parcel)).map(({ payload }) => payload);
    if (plain.length > 0) outcomes.push(...(await this.createPlain(account, plain, call)));
    let isOut = plain.length > 0;
    for (const exchange of ready.filter(isExchange)) {
      try {
        const outcome = await this.createExchange(account, exchange, call);
        if (outcome !== null) outcomes.push(outcome);
        isOut = true;
      } catch (error: unknown) {
        // An error speaks for the whole call, so it may not say "nothing was made" once something was.
        if (!isOut) throw error;
        this.reportFault(error, 'create');
        break;
      }
    }
    return outcomes;
  }

  private async createPlain(
    account: CarrierAccountView,
    payloads: readonly ZrParcel[],
    call: CarrierCall,
  ): Promise<ParcelOutcome[]> {
    const { api, createApi } = this.options;
    const request = { method: 'POST', path: 'parcels/bulk', body: { parcels: payloads } } as const;
    const { status, body } = await createApi.send(account, request, call);
    const json = carrierJsonOf(body);
    const answer = bulkAnswerOf(status, json);
    if (answer !== null) {
      return this.outcomesOf(account, { payloads, verdictFor: (reference) => verdictOf(answer, reference) }, call);
    }
    // One code for the whole request: a refused parcel gets a new reference, so only a sure no may refuse it.
    const verdict = verdictOfCode(problemTitleOf(status, json));
    if (verdict.kind === 'unclear') throw api.unreadable('create', status);
    return this.outcomesOf(account, { payloads, verdictFor: () => verdict }, call);
  }

  private async outcomesOf(
    account: CarrierAccountView,
    {
      payloads,
      verdictFor,
    }: { readonly payloads: readonly ZrParcel[]; readonly verdictFor: (reference: string) => CreateVerdict },
    call: CarrierCall,
  ): Promise<ParcelOutcome[]> {
    const outcomes: ParcelOutcome[] = [];
    for (const payload of payloads) {
      const reference = payload.externalId;
      const verdict = verdictFor(reference);
      if (verdict.kind === 'accepted') outcomes.push(accepted(reference, verdict, !account.autoValidate));
      if (verdict.kind === 'refused') outcomes.push(rejected(reference, verdict.detail));
      if (verdict.kind === 'unclear') this.options.api.unreadable('create');
      const found = verdict.kind === 'duplicate' ? await this.lookedUp(account, payload, call) : null;
      if (found !== null) outcomes.push(found);
    }
    return outcomes;
  }

  /** The new parcel of an exchange; null when it may have been made and only a later lookup can tell. */
  private async createExchange(
    account: CarrierAccountView,
    { payload, originalId }: Exchange,
    call: CarrierCall,
  ): Promise<ParcelOutcome | null> {
    const { api, reader } = this.options;
    const reference = payload.externalId;
    const body = { ...payload, originalParcelId: originalId };
    const response = await api.send(account, { method: 'POST', path: 'parcels/exchange', body }, call);
    const json = carrierJsonOf(response.body);
    // No code for a reference that exists already is documented here, so a no may mean just that and is never believed.
    if (problemTitleOf(response.status, json) !== null) {
      const found = await this.lookedUp(account, payload, call);
      if (found !== null) return found;
    }
    const answer = isSuccess(response.status) ? exchangeAnswer.safeParse(json).data : undefined;
    if (answer === undefined) throw api.unreadable('create', response.status);
    try {
      return accepted(reference, await reader.made(account, answer.newParcelId, call), !account.autoValidate);
    } catch (error: unknown) {
      this.reportFault(error, 'create');
      return null;
    }
  }

  /** What to send for one parcel, or why nothing is sent. Nothing is out yet, so even a failed lookup is a sure no. */
  private async prepare(
    account: CarrierAccountView,
    parcel: ParcelInput,
    call: CarrierCall,
  ): Promise<Ready | ReturnType<typeof rejected>> {
    const { gate, destinations, reader } = this.options;
    const { reference, storeId, exchangeOf } = parcel;
    if (!(await gate.isOpen(storeId))) return rejected(reference, D.notOpen);
    const hopeless = this.hopelessOf(parcel);
    if (hopeless !== null) return rejected(reference, hopeless);
    try {
      const to = await destinations.resolve(account, parcel, call);
      if (!to.ok) return rejected(reference, null, to.reason);
      const state = account.autoValidate ? STATE_NAMES.ready : STATE_NAMES.received;
      const stateId = await reader.stateId(account, state, call);
      if (stateId === null) return rejected(reference, D.stateUnknown);
      const payload = payloadOf(parcel, { ...to, stateId, customerId: randomUUID() });
      return { payload, originalId: exchangeOf?.carrierParcelId ?? null };
    } catch (error: unknown) {
      if (isAboutAccount(error)) throw error;
      this.reportFault(error, 'places');
      return rejected(reference, D.placesUnreadable);
    }
  }

  /** Why the carrier could not take this parcel whatever it answers, or null. */
  private hopelessOf({ collect, exchangeOf }: ParcelInput): string | null {
    if (collect > this.options.maxCollect) return D.overMaximum;
    return exchangeOf !== null && exchangeOf.carrierParcelId === null ? D.originalUnknown : null;
  }

  /**
   * The parcel the carrier had under this reference already, or null when there is none or it cannot tell: a create is
   * out, so no error of this lookup may say that nothing was made.
   */
  private async lookedUp(
    account: CarrierAccountView,
    { externalId: reference }: ZrParcel,
    call: CarrierCall,
  ): Promise<ParcelOutcome | null> {
    try {
      const found = await this.options.reader.byReference(account, reference, call);
      return found === null ? null : { ...found, alreadyExisted: true };
    } catch (error: unknown) {
      this.reportFault(error, 'find');
      return null;
    }
  }

  /** The typed errors were reported where they were made; anything else, such as our own database, is told here. */
  private reportFault(error: unknown, operation: AdapterOperation): void {
    if (!(error instanceof DomainError)) this.options.api.unreadable(operation);
  }
}
