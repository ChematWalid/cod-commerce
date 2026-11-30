'use client';

import Script from 'next/script';
import { type ReactNode, type RefObject, useCallback, useEffect, useRef } from 'react';
import { TURNSTILE_SCRIPT_URL } from './constants';
import { isMessageRecord, TURNSTILE_MESSAGE_TYPES } from './messages';

/** The part of Cloudflare's `window.turnstile` the challenge page uses. */
interface TurnstileApi {
  render(container: HTMLElement, options: Readonly<Record<string, unknown>>): string;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileWidgetProps {
  /** The public site key. */
  readonly siteKey: string;
  /** The flow the token is for (`cod_submit`); intake refuses a token of another flow (#150). */
  readonly action: string;
  /** The parent store's id, so a token earned on store B fails on store A (D3412). */
  readonly cData: string;
  /** The store page's exact origin, the only target of the token (never `'*'`). */
  readonly parentOrigin: string;
  /** The store page's language (`ar`, `fr`, `en`), or `auto`. */
  readonly language: string;
}

/** Runs the widget again when the parent store page, and only that origin, asks for a new token (D3441 (6)). */
function useResetFromParent(parentOrigin: string, widgetId: RefObject<string | null>): void {
  useEffect(() => {
    const listener = (event: MessageEvent): void => {
      if (event.origin !== parentOrigin || !isMessageRecord(event.data)) return;
      if (event.data['type'] !== TURNSTILE_MESSAGE_TYPES.reset || widgetId.current === null) return;
      window.turnstile?.reset(widgetId.current);
    };
    window.addEventListener('message', listener);
    return () => {
      window.removeEventListener('message', listener);
    };
  }, [parentOrigin, widgetId]);
}

/** Tells the parent store page whether the widget takes any room, so it shows no empty frame before or without one. */
function useShownToParent(parentOrigin: string, container: RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    const element = container.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(() => {
      const shown = element.offsetHeight > 0;
      window.parent.postMessage({ type: TURNSTILE_MESSAGE_TYPES.shown, shown }, parentOrigin);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [parentOrigin, container]);
}

/**
 * The Turnstile widget of the challenge page (D3415). Each token, and `''` when it expires or the widget fails, is
 * posted to the parent store page's exact origin; a reset asked by that origin runs the widget again for a new token.
 */
export function TurnstileWidget({ siteKey, action, cData, parentOrigin, language }: TurnstileWidgetProps): ReactNode {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const post = useCallback(
    (token: string): void => {
      window.parent.postMessage({ type: TURNSTILE_MESSAGE_TYPES.token, token }, parentOrigin);
    },
    [parentOrigin],
  );
  const renderWidget = useCallback((): void => {
    if (container.current === null || window.turnstile === undefined || widgetId.current !== null) return;
    const cleared = (): void => {
      post('');
    };
    widgetId.current = window.turnstile.render(container.current, {
      sitekey: siteKey,
      action,
      cData,
      // The widget takes room only when the visitor must interact; a passed check shows nothing in the form.
      appearance: 'interaction-only',
      language,
      callback: post,
      'expired-callback': cleared,
      'error-callback': cleared,
    });
  }, [siteKey, action, cData, language, post]);
  useResetFromParent(parentOrigin, widgetId);
  useShownToParent(parentOrigin, container);
  return (
    <>
      <Script src={TURNSTILE_SCRIPT_URL} strategy="afterInteractive" onReady={renderWidget} />
      <div ref={container} />
    </>
  );
}
