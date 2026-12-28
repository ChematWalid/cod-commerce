import { isParcelEnd, TERMINAL_TRACKING_STATUSES, TRACKING_STATUSES, type TrackingStatus } from '@cod/shared';
import { z } from 'zod';
import scheduleData from '../data/poll-schedule.json';

const MS_PER_SECOND = 1000;
const MS_PER_DAY = 86_400_000;
/** The checks of one batch are spread over this share of their delay, so they do not all come back at once. */
const JITTER = 0.1;
/** How much later each further check in vain is. */
const BACKOFF_FACTOR = 2;
/** How many times fewer parcels share a question after each one in vain. */
const QUESTION_FACTOR = 10;

/** One bad answer must never end the tracking of a real parcel. */
const UNKNOWN_ANSWERS_MIN = 2;

const positive = z.number().int().positive();
const moving = TRACKING_STATUSES.filter((status) => !TERMINAL_TRACKING_STATUSES.includes(status));

/** `data/poll-schedule.json`, checked when the module loads; a bad edit stops the boot. */
const schedule = z
  .strictObject({
    checkEverySeconds: z.record(z.enum(moving), positive),
    ended: z.strictObject({ everySeconds: positive, forDays: positive }),
    backoff: z.strictObject({ firstSeconds: positive, maxSeconds: positive }),
    unknown: z.strictObject({ answers: positive.min(UNKNOWN_ANSWERS_MIN), everySeconds: positive }),
    claimSeconds: positive,
    batchParcels: positive,
    parcelsPerRun: positive,
    callsPerRun: positive,
    failuresPerRun: positive,
  })
  .parse(scheduleData);

/** The most parcels one call names, unless the adapter takes fewer. */
export const POLL_BATCH_PARCELS = schedule.batchParcels;
/** An account's share of one tick, in parcels and in calls: the rest of its rate is left to dispatches. */
export const POLL_PARCELS_PER_RUN = schedule.parcelsPerRun;
export const POLL_CALLS_PER_RUN = schedule.callsPerRun;
/** How many questions in vain end a run: past that, it is the carrier and not one of the parcels. */
export const POLL_FAILURES_PER_RUN = schedule.failuresPerRun;
/** How many times in a row a carrier must say that it has no such parcel before we believe it. */
export const POLL_UNKNOWN_ANSWERS = schedule.unknown.answers;
/** How long a run keeps the parcels it asks about; past it, a run that died is made up for. */
export const POLL_CLAIM_MS = schedule.claimSeconds * MS_PER_SECOND;

const after = (now: Date, seconds: number, random: number): Date =>
  new Date(now.getTime() + Math.round(seconds * MS_PER_SECOND * (1 + JITTER * random)));

/** When a parcel now at `status` is checked again; an ended one too, for its carrier may still say otherwise. */
export function nextCheckOf(status: TrackingStatus | null, now: Date, random: number): Date {
  const stage = status ?? 'to-desk';
  const seconds = isParcelEnd(stage) ? schedule.ended.everySeconds : schedule.checkEverySeconds[stage];
  return after(now, seconds, random);
}

/** Whether the parcel ended so long ago that its carrier is no longer asked. */
export const endedLongAgo = (
  {
    trackingStatus,
    lastEventAt,
  }: { readonly trackingStatus: TrackingStatus | null; readonly lastEventAt: Date | null },
  now: Date,
): boolean =>
  trackingStatus !== null &&
  isParcelEnd(trackingStatus) &&
  lastEventAt !== null &&
  now.getTime() - lastEventAt.getTime() > schedule.ended.forDays * MS_PER_DAY;

/** When a parcel whose last `failedChecks` checks gave nothing is checked again: twice as late each time. */
export function backoffOf(failedChecks: number, now: Date, random: number): Date {
  const { firstSeconds, maxSeconds } = schedule.backoff;
  return after(now, Math.min(firstSeconds * BACKOFF_FACTOR ** Math.max(failedChecks - 1, 0), maxSeconds), random);
}

/** When a parcel its carrier does not know is asked for again: late enough that one outage gives one such answer. */
export const unknownCheckOf = (now: Date, random: number): Date => after(now, schedule.unknown.everySeconds, random);

/** When a carrier that asked for a pause of `seconds` is asked again. */
export const pauseOf = (seconds: number, now: Date, random: number): Date => after(now, seconds, random);

/**
 * The questions to ask about `parcels`, at most `size` in each. One number may spoil the whole answer, so those already
 * asked in vain are asked last and in ever smaller groups, down to one: the others are not held back for long.
 */
export function questionsOf<Parcel extends { readonly failedChecks: number }>(
  parcels: readonly Parcel[],
  size: number,
): Parcel[][] {
  const questions: Parcel[][] = [];
  for (const failedChecks of [...new Set(parcels.map((parcel) => parcel.failedChecks))].sort((a, b) => a - b)) {
    const alike = parcels.filter((parcel) => parcel.failedChecks === failedChecks);
    const share = Math.max(Math.ceil(size / QUESTION_FACTOR ** failedChecks), 1);
    for (let start = 0; start < alike.length; start += share) questions.push(alike.slice(start, start + share));
  }
  return questions;
}
