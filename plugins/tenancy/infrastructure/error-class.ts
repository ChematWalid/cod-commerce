/** The class name of a thrown value: logs say this, never its message, which may quote SQL or a value (S11). */
export const errorClassOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

/** One JSON log line with an `event` name and the error class only, as the P4 parts write theirs. */
export const faultLine = (event: string, error: unknown, fields: Record<string, unknown> = {}): string =>
  JSON.stringify({ event, ...fields, errorClass: errorClassOf(error) });
