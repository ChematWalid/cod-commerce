export interface WordReader {
  readsAsPartlyAccepted(rawStatus: string): boolean;
}

interface DatedWord {
  readonly rawStatus: string | null;
  readonly recordedAt: Date;
}

export const saysPartlyAccepted = (carrier: WordReader | null, rawStatus: string | null): boolean =>
  rawStatus !== null && carrier?.readsAsPartlyAccepted(rawStatus) === true;

export const saidPartlyAccepted = (
  carrier: WordReader | null,
  words: readonly DatedWord[],
  correctedAt: Date | null,
): boolean =>
  words.some(
    ({ rawStatus, recordedAt }) =>
      (correctedAt === null || recordedAt > correctedAt) && saysPartlyAccepted(carrier, rawStatus),
  );
