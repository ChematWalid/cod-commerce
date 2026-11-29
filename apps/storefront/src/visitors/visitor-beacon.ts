import { PATH_MAX, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import type { DraftAttribution } from '../checkout/attribution';
import { type DeviceIdStorage, deviceIdOf } from '../checkout/device-id';
import { VISITOR_BEACON_INTERVAL_MS } from './constants';

/** What the beacon runs on: the relay post, the browser's device id, attribution, path, visibility and timers. */
export interface VisitorBeaconDeps {
  /** Posts `body` to a relay path; resolves whatever the answer, rejects only when the request could not be made. */
  readonly post: (path: string, body: Record<string, unknown>) => Promise<void>;
  readonly deviceId: () => string;
  /** This session's attribution (D3420), or nothing when the landing carried none. */
  readonly attribution: () => DraftAttribution | undefined;
  readonly currentPath: () => string;
  readonly isVisible: () => boolean;
  /** Calls `listener` on every visibility change; answers the unsubscribe. */
  readonly onVisibilityChange: (listener: () => void) => () => void;
  readonly setInterval: (run: () => void, ms: number) => number;
  readonly clearInterval: (timer: number) => void;
}

/** The beacon of one store page. */
export interface VisitorBeacon {
  /** Beacons now and every 30 seconds while the page is visible, pausing while it is hidden. */
  start(): void;
  /** Stops the timer and the visibility listener. */
  stop(): void;
  /** Sends one page view of the current path. */
  pageView(): void;
}

function logSendFailure(error: unknown): void {
  const errorClass = error instanceof Error ? error.name : typeof error;
  console.warn(JSON.stringify({ level: 'warn', event: 'storefront.visitors.send_failed', errorClass }));
}

/** The page view body of the current path, with the session's attribution when it has one. */
function trackBodyOf(deps: VisitorBeaconDeps, path: string): Record<string, unknown> {
  const attribution = deps.attribution();
  return { deviceId: deps.deviceId(), path, ...(attribution !== undefined && { attribution }) };
}

/**
 * The visitor beacon island's logic (D3417, D3423): a page view per path and a beacon every 30 seconds while the page
 * is visible (Page Visibility API), fire and forget. It decides nothing: the api counts, limits and stores (ADR 0017).
 */
export function createVisitorBeacon(deps: VisitorBeaconDeps): VisitorBeacon {
  let timer: number | null = null;
  let unsubscribe: (() => void) | null = null;
  const path = (): string => deps.currentPath().slice(0, PATH_MAX);
  const send = (relayPath: string, body: Record<string, unknown>): void => {
    deps.post(relayPath, body).catch(logSendFailure);
  };
  const beaconNow = (): void => {
    send(STOREFRONT_RELAY_PATHS.liveBeacon, { deviceId: deps.deviceId(), path: path() });
  };
  const pause = (): void => {
    if (timer !== null) deps.clearInterval(timer);
    timer = null;
  };
  const sync = (): void => {
    if (!deps.isVisible()) {
      pause();
      return;
    }
    if (timer !== null) return;
    beaconNow();
    timer = deps.setInterval(beaconNow, VISITOR_BEACON_INTERVAL_MS);
  };
  return {
    start: () => {
      unsubscribe ??= deps.onVisibilityChange(sync);
      sync();
    },
    stop: () => {
      pause();
      unsubscribe?.();
      unsubscribe = null;
    },
    pageView: () => {
      send(STOREFRONT_RELAY_PATHS.visitorsTrack, trackBodyOf(deps, path()));
    },
  };
}

/**
 * The island's device id (D3482): the browser's stored one, or, when storage is unavailable, one id generated once and
 * kept for the island's lifetime, so a page without storage stays one live device instead of a new one per beacon.
 */
export function islandDeviceId(storage: () => DeviceIdStorage | null, newId: () => string): () => string {
  let fallback: string | undefined;
  const once = (): string => (fallback ??= newId());
  return () => deviceIdOf(storage(), once);
}
