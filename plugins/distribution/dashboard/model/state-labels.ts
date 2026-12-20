import type { AssigneeState, ORDER_CHANNELS } from '@cod/shared';

/** What a member's state is called, in words (never colour alone), and the badge variant that carries it. */
export const STATE_PRESENTATION: Readonly<
  Record<AssigneeState, { readonly messageId: string; readonly variant: 'success' | 'warning' | 'default' | 'outline' }>
> = {
  eligible: { messageId: 'distribution.state-eligible', variant: 'success' },
  'at-limit': { messageId: 'distribution.state-at-limit', variant: 'warning' },
  paused: { messageId: 'distribution.state-paused', variant: 'default' },
  inactive: { messageId: 'distribution.state-inactive', variant: 'outline' },
};

/** How each order source is worded; the sources are the channels an order can be placed through. */
export const SOURCE_MESSAGE_IDS: Readonly<Record<(typeof ORDER_CHANNELS)[number], string>> = {
  storefront: 'distribution.source-storefront',
  dashboard: 'distribution.source-dashboard',
  integration: 'distribution.source-integration',
};
