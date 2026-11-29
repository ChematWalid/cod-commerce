import { TURNSTILE_TOKEN_MAX, TURNSTILE_TOKEN_PATTERN } from '@cod/shared';
import { isMessageRecord, TURNSTILE_MESSAGE_TYPES } from '../challenge/messages';
import { TURNSTILE_WAIT_MS } from './constants';

/** What the token source asks of the framed challenge page: run the widget again for a new token. */
export interface TurnstileWidgetChannel {
  reset(): void;
}

/** A message event as the source reads it: who sent it, and what. */
export interface FrameMessage {
  readonly origin: string;
  readonly data: unknown;
}

/** The token of a challenge message: `''` for an expired token, `null` for anything that is not a token message. */
function tokenOf(data: unknown): string | null {
  if (!isMessageRecord(data) || data['type'] !== TURNSTILE_MESSAGE_TYPES.token) return null;
  const token = data['token'];
  if (typeof token !== 'string' || token.length > TURNSTILE_TOKEN_MAX) return null;
  return TURNSTILE_TOKEN_PATTERN.test(token) ? token : null;
}

/**
 * The Turnstile tokens the challenge frame posts to the checkout (D3415). Only messages from the challenge origin
 * count. A token is single-use (D3441 (6)): {@link take} hands it out once and resets the widget, so every submit,
 * the re-submit after a 409 included, carries a token of its own. When none arrives within `waitMs` the submit goes
 * without one (the in-app webview case, recorded as `TURNSTILE_MISSING`).
 */
export class TurnstileTokens {
  private readonly challengeOrigin: string;
  private widget: TurnstileWidgetChannel | null;
  private readonly waitMs: number;
  private token: string | null = null;
  private waiting: ((token: string) => void) | null = null;

  constructor(challengeOrigin: string, widget: TurnstileWidgetChannel | null = null, waitMs = TURNSTILE_WAIT_MS) {
    this.challengeOrigin = challengeOrigin;
    this.widget = widget;
    this.waitMs = waitMs;
  }

  /** Connects the framed widget once it is mounted; until then a spent token resets nothing. */
  connect(widget: TurnstileWidgetChannel): void {
    this.widget = widget;
  }

  /** Reads one message event; anything but a token message from the challenge origin is ignored. */
  receive(message: FrameMessage): void {
    if (message.origin !== this.challengeOrigin) return;
    const token = tokenOf(message.data);
    if (token === null) return;
    this.token = token === '' ? null : token;
    if (this.token !== null && this.waiting !== null) this.waiting(this.token);
  }

  /** The current token, spent: the widget is reset for the next one. Waits up to `waitMs` when none is held yet. */
  async take(): Promise<string | undefined> {
    const token = this.token ?? (await this.nextToken());
    this.token = null;
    if (token !== undefined) this.widget?.reset();
    return token;
  }

  private nextToken(): Promise<string | undefined> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.waiting = null;
        resolve(undefined);
      }, this.waitMs);
      this.waiting = (token) => {
        clearTimeout(timer);
        this.waiting = null;
        resolve(token);
      };
    });
  }
}
