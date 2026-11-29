/**
 * Where a daily purge remembers the last business it reached (#357), so the next run starts after it instead of at the
 * first business again. Best effort: a cursor that cannot be read starts the run at the first business, and one that
 * cannot be written is lost; neither ever fails the purge.
 */
export interface PurgeCursorPort {
  /** The business the previous run of `taskId` stopped at, or `null` (none, finished lap, or unreadable). */
  read(taskId: string): Promise<string | null>;
  /** Remembers where this run of `taskId` stopped; `null` once a run went round every business. */
  write(taskId: string, businessId: string | null): Promise<void>;
}
