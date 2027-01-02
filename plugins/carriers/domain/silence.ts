import { SILENCE_GAP_MAX_MS, SILENCE_NOTE_MS } from './constants';

const MS_PER_DAY = 86_400_000;

export interface Silence {
  readonly silentSince: Date | null;
  readonly unansweredAt: Date | null;
}

export const ANSWERS_AGAIN: Silence = { silentSince: null, unansweredAt: null };

const ANSWERED: readonly string[] = ['auth', 'rate_limited'];
const UNANSWERED: readonly string[] = ['unavailable', 'no_answer'];

const wentOn = ({ unansweredAt }: Silence, now: Date): boolean =>
  unansweredAt !== null && now.getTime() - unansweredAt.getTime() <= SILENCE_GAP_MAX_MS;
const wasJustNoted = ({ unansweredAt }: Silence, now: Date): boolean =>
  unansweredAt !== null && now.getTime() - unansweredAt.getTime() < SILENCE_NOTE_MS;

/** What to note of the silence after a call, `failure` null when it was answered; null for nothing to note. */
export function silenceAfter(before: Silence, failure: { readonly kind: string } | null, now: Date): Silence | null {
  if (failure === null || ANSWERED.includes(failure.kind)) return before.silentSince === null ? null : ANSWERS_AGAIN;
  if (!UNANSWERED.includes(failure.kind) || wasJustNoted(before, now)) return null;
  return { silentSince: wentOn(before, now) ? before.silentSince : now, unansweredAt: now };
}

export const unansweredDaysOf = ({ silentSince, unansweredAt }: Silence): number =>
  silentSince === null || unansweredAt === null
    ? 0
    : Math.floor((unansweredAt.getTime() - silentSince.getTime()) / MS_PER_DAY);
