import type { StorefrontClientEvent } from '@cod/shared';

/** What the storefront api counts (#554). */
export interface StorefrontSignalsPort {
  clientIssue(event: StorefrontClientEvent): void;
  cdnPurge(result: 'ok' | 'failed'): void;
}
