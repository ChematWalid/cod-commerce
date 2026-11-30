'use client';

import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { StorefrontLocale } from '@cod/shared';
import {
  CHALLENGE_LANGUAGE_PARAM,
  CHALLENGE_PARENT_PARAM,
  isMessageRecord,
  TURNSTILE_MESSAGE_TYPES,
} from '../challenge/messages';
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

/**
 * The challenge page URL for this store page: its root, told which origin to post the token to (D3415) and which
 * language the widget speaks if it has to show.
 */
function challengeSrc(challengeOrigin: string, parent: string, language: StorefrontLocale): string {
  const query = new URLSearchParams({ [CHALLENGE_PARENT_PARAM]: parent, [CHALLENGE_LANGUAGE_PARAM]: language });
  return `${new URL('/', challengeOrigin).toString()}?${query.toString()}`;
}

/** Whether `event` is the challenge page saying its widget appeared (`true`) or went (`false`); `null` otherwise. */
export function shownOf(event: MessageEvent, challengeOrigin: string): boolean | null {
  if (event.origin !== challengeOrigin || !isMessageRecord(event.data)) return null;
  return event.data['type'] === TURNSTILE_MESSAGE_TYPES.shown ? event.data['shown'] === true : null;
}

/** Takes the challenge page's tokens and shown/hidden notes, and resets its widget after each spent token. */
function useChallengeMessages(
  tokens: TurnstileTokens | null,
  challengeOrigin: string | null,
  frameRef: RefObject<HTMLIFrameElement | null>,
  setShown: (shown: boolean) => void,
): void {
  useEffect(() => {
    if (tokens === null || challengeOrigin === null) return undefined;
    tokens.connect({
      reset: () => {
        frameRef.current?.contentWindow?.postMessage({ type: TURNSTILE_MESSAGE_TYPES.reset }, challengeOrigin);
      },
    });
    const listener = (event: MessageEvent): void => {
      tokens.receive(event);
      const widgetShown = shownOf(event, challengeOrigin);
      if (widgetShown !== null) setShown(widgetShown);
    };
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
    };
  }, [tokens, challengeOrigin, frameRef, setShown]);
}

/**
 * Frames the challenge page (`challenge.<platformDomain>`, ADR 0012: the Turnstile script never loads on store
 * pages) and listens for its tokens, from that origin only. A token is spent per submit and the widget reset for the
 * next one (D3441 (6)); without a challenge, or past `TURNSTILE_WAIT_MS`, a submit goes without a token (D3413). The
 * frame loads at once but takes no room until the page says its widget shows, so a widget that never renders (a
 * blocked script, a failed challenge) leaves no empty box in the form.
 */
export function useTurnstileFrame(
  challengeOrigin: string | null,
  title: string,
  language: StorefrontLocale,
): TurnstileFrame {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [shown, setShown] = useState(false);
  const parent = useSyncExternalStore(noSubscription, pageOrigin, noOrigin);
  const tokens = useMemo(
    () => (challengeOrigin === null ? null : new TurnstileTokens(challengeOrigin)),
    [challengeOrigin],
  );
  useChallengeMessages(tokens, challengeOrigin, frameRef, setShown);
  const takeToken = useCallback<TurnstileTokenSource>(() => tokens?.take() ?? NO_TOKEN(), [tokens]);
  const frame =
    challengeOrigin === null || parent === null ? null : (
      <iframe
        ref={frameRef}
        className="turnstile-frame"
        data-shown={shown ? '' : undefined}
        loading="eager"
        title={title}
        src={challengeSrc(challengeOrigin, parent, language)}
      />
    );
  return { frame, takeToken };
}
