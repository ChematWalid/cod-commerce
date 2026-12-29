import type { HandMoves } from './hand-moves';
import type { HeardWord } from './ports/parcel-ends.port';

export type WordReader = Pick<HandMoves, 'readsAsPartlyAccepted'>;

export const saysPartlyAccepted = (carrier: WordReader | null, rawStatus: string | null): boolean =>
  rawStatus !== null && carrier?.readsAsPartlyAccepted(rawStatus) === true;

export const saidPartlyAccepted = (
  carrier: WordReader | null,
  words: readonly HeardWord[],
  correctedAt: Date | null,
): boolean =>
  words.some(
    ({ rawStatus, recordedAt }) =>
      (correctedAt === null || recordedAt > correctedAt) && saysPartlyAccepted(carrier, rawStatus),
  );
