import { TERMINAL_TRACKING_STATUSES, type ParcelHistoryEntry, type ParcelNote } from '@cod/shared';
import type { ParcelHistoryRow } from './ports/apply-parcel-event.port';

const MS_PER_SECOND = 1000;

/** The stages in the order they happened, each with how long it lasted; the current and final ones have none. */
export function historyOf(rows: readonly ParcelHistoryRow[]): ParcelHistoryEntry[] {
  const stages = rows
    .filter((row) => row.kind === 'status')
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  return stages.map(({ status, rawStatus, occurredAt, source }, index) => {
    const next = stages[index + 1];
    const over = next !== undefined && !(status !== null && TERMINAL_TRACKING_STATUSES.includes(status));
    const seconds = over ? Math.round((next.occurredAt.getTime() - occurredAt.getTime()) / MS_PER_SECOND) : null;
    return { status, rawStatus, occurredAt: occurredAt.toISOString(), source, seconds };
  });
}

/** The courier's notes, newest first. */
export const notesOf = (rows: readonly ParcelHistoryRow[]): ParcelNote[] =>
  rows
    .filter((row) => row.kind === 'note')
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .map(({ note, driverPhone, occurredAt }) => ({
      text: note ?? '',
      driverPhone,
      occurredAt: occurredAt.toISOString(),
    }));
