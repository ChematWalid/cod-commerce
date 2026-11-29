'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useRef } from 'react';
import { captureSessionAttribution } from '../checkout/attribution';
import { deviceIdOf } from '../checkout/device-id';
import { browserCartStorage } from '../client/cart-store';
import { createVisitorBeacon, type VisitorBeacon } from './visitor-beacon';

/** A same-origin relay POST that survives the page being left (`keepalive`); a refusal is the api's to count, not ours. */
async function relayPost(path: string, body: Record<string, unknown>): Promise<void> {
  await window.fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    keepalive: true,
    body: JSON.stringify(body),
  });
}

function browserBeacon(): VisitorBeacon {
  return createVisitorBeacon({
    post: relayPost,
    deviceId: () => deviceIdOf(browserCartStorage()),
    attribution: captureSessionAttribution,
    // The browser's own path: a rewritten tenant route never shows the internal `/_t/...` path here.
    currentPath: () => window.location.pathname,
    isVisible: () => document.visibilityState === 'visible',
    onVisibilityChange: (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => {
        document.removeEventListener('visibilitychange', listener);
      };
    },
    setInterval: (run, ms) => window.setInterval(run, ms),
    clearInterval: (timer) => {
      window.clearInterval(timer);
    },
  });
}

/**
 * Tells the api a buyer is on the store (D3417, D3423): one page view per path and a beacon every 30 seconds while the
 * page is visible. It sits in the tenant layout, which stays mounted across client navigations, renders nothing and
 * never blocks rendering; every send is fire and forget.
 */
export function VisitorBeaconIsland(): ReactNode {
  const beacon = useRef<VisitorBeacon | null>(null);
  const pathname = usePathname();
  useEffect(() => {
    const started = browserBeacon();
    beacon.current = started;
    started.start();
    return () => {
      started.stop();
      beacon.current = null;
    };
  }, []);
  useEffect(() => {
    beacon.current?.pageView();
  }, [pathname]);
  return null;
}
