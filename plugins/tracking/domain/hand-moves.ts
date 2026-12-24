import { TERMINAL_TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';

/** What decides whether a member may move a parcel by hand. */
export interface HandMoves {
  readonly manualStatus: boolean;
  readonly loginRefused: boolean;
}

/**
 * Whether a member may bring a parcel to `status`: anywhere when its carrier reports nothing; only to its end when the
 * carrier refuses the account's login, since nobody else would ever tell us (D5126).
 */
export const movesByHand = (carrier: HandMoves | null, status: TrackingStatus): boolean =>
  carrier !== null && (carrier.manualStatus || (carrier.loginRefused && TERMINAL_TRACKING_STATUSES.includes(status)));
