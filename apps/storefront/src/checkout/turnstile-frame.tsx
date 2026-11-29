'use client';

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { CHALLENGE_PARENT_PARAM, TURNSTILE_MESSAGE_TYPES } from '../challenge/messages';
import { TurnstileTokens } from './turnstile-token';
import type { TurnstileTokenSource } from './use-submit-order';

/** The checkout's Turnstile: the framed challenge page, and the token source each submit takes from. */
export interface TurnstileFrame {
  readonly frame: ReactNode;
  readonly takeToken: TurnstileTokenSource;
}

const noSubscription = (): (() => void) => () => undefined;
const pageOrigin = (): string => window.location.origin;
const noOrigin = (): null => null;
const NO_TOKEN: TurnstileTokenSource = () => Promise.resolve(undefined);

/** The challenge page URL for this store page: its root, told which origin to post the token to (D3415). */
function challengeSrc(challengeOrigin: string, parent: string): string {
  const query = new URLSearchParams({ [CHALLENGE_PARENT_PARAM]: parent });
  return `${new URL('/', challengeOrigin).toString()}?${query.toString()}`;
}

/**
 * Frames the challenge page (`challenge.<platformDomain>`, ADR 0012: the Turnstile script never loads on store
 * pages) and listens for its tokens, from that origin only. A token is spent per submit and the widget reset for the
 * next one (D3441 (6)); without a challenge, or past `TURNSTILE_WAIT_MS`, a submit goes without a token (D3413).
 */
export function useTurnstileFrame(challengeOrigin: string | null, title: string): TurnstileFrame {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const parent = useSyncExternalStore(noSubscription, pageOrigin, noOrigin);
  const tokens = useMemo(
    () => (challengeOrigin === null ? null : new TurnstileTokens(challengeOrigin)),
    [challengeOrigin],
  );
  useEffect(() => {
    if (tokens === null || challengeOrigin === null) return undefined;
    tokens.connect({
      reset: () => {
        frameRef.current?.contentWindow?.postMessage({ type: TURNSTILE_MESSAGE_TYPES.reset }, challengeOrigin);
      },
    });
    const listener = (event: MessageEvent): void => {
      tokens.receive(event);
    };
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
    };
  }, [tokens, challengeOrigin]);
  const takeToken = useCallback<TurnstileTokenSource>(() => tokens?.take() ?? NO_TOKEN(), [tokens]);
  const frame =
    challengeOrigin === null || parent === null ? null : (
      <iframe
        ref={frameRef}
        className="turnstile-frame"
        loading="eager"
        title={title}
        src={challengeSrc(challengeOrigin, parent)}
      />
    );
  return { frame, takeToken };
}
