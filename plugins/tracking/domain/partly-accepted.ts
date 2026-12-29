import type { HandMoves } from './hand-moves';
import type { ParcelHistoryRow } from './ports/apply-parcel-event.port';

type WordReader = Pick<HandMoves, 'readsAsPartlyAccepted'>;

export const saysPartlyAccepted = (carrier: WordReader | null, rawStatus: string | null): boolean =>
  rawStatus !== null && carrier?.readsAsPartlyAccepted(rawStatus) === true;

export const saidPartlyAccepted = (
  carrier: WordReader | null,
  history: readonly Pick<ParcelHistoryRow, 'rawStatus' | 'occurredAt'>[],
  since: Date | null,
): boolean =>
  history.some(
    ({ rawStatus, occurredAt }) => (since === null || occurredAt > since) && saysPartlyAccepted(carrier, rawStatus),
  );
