import type { CancelReasonDto } from '../dto';

/** What the cancel dialog knows when it decides whether the order may be cancelled yet. */
export interface CancelFormState {
  /** The business requires a reason (its order settings). */
  readonly required: boolean;
  /** The business has a live reason to choose from; with none, a required reason cannot be asked for. */
  readonly hasReasons: boolean;
  readonly chosen: Pick<CancelReasonDto, 'askForNote'> | undefined;
  readonly note: string;
}

/** True while the dialog still lacks what the policy needs: a reason when required, a note when the reason asks. */
export function cancelFormMissing({ required, hasReasons, chosen, note }: CancelFormState): boolean {
  if (required && hasReasons && chosen === undefined) return true;
  return chosen?.askForNote === true && note.trim() === '';
}

/** The note to send: only a reason that asks for one takes it, trimmed, and an empty note is none. */
export function noteOf(chosen: Pick<CancelReasonDto, 'askForNote'> | undefined, note: string): string | undefined {
  const text = chosen?.askForNote === true ? note.trim() : '';
  return text === '' ? undefined : text;
}
