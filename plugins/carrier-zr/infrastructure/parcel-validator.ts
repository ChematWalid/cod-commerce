import type { CarrierApi } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type CarrierCall,
  carrierJsonOf,
  CarrierRateLimitedError,
  type ParcelRef,
} from '@cod/shared';
import type { CarrierParcelRow } from '../domain/answers';
import { STATE_NAMES, VALIDATE_RETRY_SECONDS, VALIDATE_RUN_MS } from '../domain/constants';
import { isSuccess, problemTitleOf } from '../domain/problems';
import { isWaiting } from '../domain/statuses';
import type { ParcelReader } from './parcel-reader';

/** How many moved parcels are remembered at most. */
const MOVED_MAX = 10_000;

/** Tells the carrier that waiting parcels are ready. */
export class ParcelValidator {
  // shortcut: per process; several workers may each move a parcel once more before its run counts
  private readonly everMoved = new Set<string>();

  constructor(
    private readonly api: CarrierApi,
    private readonly reader: ParcelReader,
  ) {}

  /**
   * The parcels that are ready now, those that were before included. They are all read first: moving one that already
   * left could bring it back to the start. One the carrier does not list, or whose state we do not know, is reported and
   * left out, so it holds up no other.
   *
   * @throws {CarrierRateLimitedError} when time or our turns run out; the next run finds the parcels already moved ready.
   * It uses up no try when this run moved a parcel for the first time, so many parcels take as many runs as they need,
   * and a carrier that says yes and moves nothing still ends.
   */
  async validate(
    account: CarrierAccountView,
    parcels: readonly ParcelRef[],
    call: CarrierCall,
  ): Promise<readonly string[]> {
    const endsAt = Date.now() + VALIDATE_RUN_MS;
    const rows = await this.reader.rows(account, parcels, call);
    const ready: string[] = [];
    const waiting: CarrierParcelRow[] = [];
    for (const { trackingNumber } of parcels) {
      const row = rows.get(trackingNumber);
      const waits = row === undefined ? null : isWaiting(row.state.name);
      if (row === undefined || waits === null) this.api.unreadable('statuses');
      else if (waits) waiting.push(row);
      else ready.push(trackingNumber);
    }
    return waiting.length === 0 ? ready : [...ready, ...(await this.moveAll(account, { waiting, endsAt }, call))];
  }

  private async moveAll(
    account: CarrierAccountView,
    { waiting, endsAt }: { readonly waiting: readonly CarrierParcelRow[]; readonly endsAt: number },
    call: CarrierCall,
  ): Promise<string[]> {
    const newStateId = await this.reader.stateId(account, STATE_NAMES.ready, call);
    if (newStateId === null) throw this.api.unreadable('statuses');
    const moved: string[] = [];
    let isFurther = false;
    for (const [index, { id: parcelId, trackingNumber }] of waiting.entries()) {
      if (Date.now() > endsAt) throw new CarrierRateLimitedError(VALIDATE_RETRY_SECONDS, { notSent: isFurther });
      try {
        if (!(await this.move(account, { parcelId, newStateId }, call))) continue;
      } catch (error: unknown) {
        // "Not sent" is said of the whole call: once a request went out, it holds only for a run that got further.
        if (index > 0 && error instanceof CarrierRateLimitedError && error.notSent) {
          throw new CarrierRateLimitedError(error.retryAfterSeconds, { notSent: isFurther });
        }
        throw error;
      }
      moved.push(trackingNumber);
      isFurther = this.isFirstMove(parcelId) || isFurther;
    }
    return moved;
  }

  private isFirstMove(parcelId: string): boolean {
    if (this.everMoved.has(parcelId)) return false;
    const [oldest] = this.everMoved;
    if (this.everMoved.size >= MOVED_MAX && oldest !== undefined) this.everMoved.delete(oldest);
    this.everMoved.add(parcelId);
    return true;
  }

  /** False, reported unless it is the carrier's own no, when the parcel was not surely moved. */
  private async move(
    account: CarrierAccountView,
    body: { readonly parcelId: string; readonly newStateId: string },
    call: CarrierCall,
  ): Promise<boolean> {
    const request = { method: 'PATCH', path: `parcels/${body.parcelId}/state`, body } as const;
    const { status, body: answer } = await this.api.send(account, request, call);
    if (isSuccess(status)) return true;
    if (problemTitleOf(status, carrierJsonOf(answer)) === null) this.api.unreadable('statuses', status);
    return false;
  }
}
