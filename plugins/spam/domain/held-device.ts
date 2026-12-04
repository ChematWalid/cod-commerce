import { deviceOfUserAgent, type HeldDevice, type PublicOrderDraft } from '@cod/shared';

/** A device's distinct submits, numbers and wilayas in the last 24 hours, this submit included (D4503). */
export type VelocityCounts = Pick<HeldDevice, 'submissions24h' | 'phones24h' | 'wilayas24h'>;

/**
 * The device a submit came from (D4516): keyed by the client device id, described by its user agent through the
 * shared table, with its 24 h counts. Neither the IP nor the full user agent is kept.
 */
export function heldDeviceOf(
  draft: Pick<PublicOrderDraft, 'deviceId' | 'userAgent'>,
  counts: VelocityCounts,
): HeldDevice {
  return { ...deviceOfUserAgent(draft.userAgent), key: draft.deviceId, ...counts };
}
