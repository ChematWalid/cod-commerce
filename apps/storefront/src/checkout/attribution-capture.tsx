'use client';

import { type ReactNode, useEffect } from 'react';
import { captureSessionAttribution } from './attribution';

/**
 * Captures the session's attribution from the page the buyer landed on (D3420). It sits in the tenant layout, which
 * stays mounted across client navigations, so it runs once per document load; a later full load reads what the
 * landing stored instead of its own URL.
 */
export function AttributionCapture(): ReactNode {
  useEffect(() => {
    captureSessionAttribution();
  }, []);
  return null;
}
