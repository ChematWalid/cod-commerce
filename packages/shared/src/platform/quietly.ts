/** Runs a recorder; its fault must never change the outcome of the work it measures. */
export function quietly(record: () => void): void {
  try {
    record();
  } catch {
    // Dropped on purpose: a lost measurement is better than a failed order, login or job.
  }
}
