/** What a log line may say about a thrown value: its class name, never its message, which can quote buyer data. */
export function errorClassOf(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/** Logs one warning line `{ level, event, errorClass }`; `errorClass` is left out when there is no error. */
export function logClientIssue(event: string, error?: unknown): void {
  const errorClass = error === undefined ? undefined : errorClassOf(error);
  console.warn(JSON.stringify({ level: 'warn', event, errorClass }));
}
