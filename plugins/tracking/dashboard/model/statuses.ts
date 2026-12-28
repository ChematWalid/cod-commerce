import type { PayoutFilter, StatusColor, TrackingStatus, TrackingView } from '@cod/shared';

/** The words and dot colour of each status; the words are the shipment card's own (issue 625). */
export const STATUS_STYLES: Readonly<Record<TrackingStatus, { readonly labelId: string; readonly tone: StatusColor }>> =
  {
    'awaiting-validation': { labelId: 'tracking.status-awaiting-validation', tone: 'gray' },
    'to-desk': { labelId: 'tracking.status-to-desk', tone: 'blue' },
    'in-desk': { labelId: 'tracking.status-in-desk', tone: 'blue' },
    'in-transit': { labelId: 'tracking.status-in-transit', tone: 'teal' },
    'arrived-at-province': { labelId: 'tracking.status-arrived-at-province', tone: 'teal' },
    'out-for-delivery': { labelId: 'tracking.status-out-for-delivery', tone: 'teal' },
    suspended: { labelId: 'tracking.status-suspended', tone: 'amber' },
    'delivery-failed': { labelId: 'tracking.status-delivery-failed', tone: 'red' },
    returning: { labelId: 'tracking.status-returning', tone: 'orange' },
    delivered: { labelId: 'tracking.status-delivered', tone: 'green' },
    returned: { labelId: 'tracking.status-returned', tone: 'orange' },
    lost: { labelId: 'tracking.status-lost', tone: 'red' },
  };

/** The dot of a colour, in theme tokens. */
export const DOT_CLASSES: Readonly<Record<StatusColor, string>> = {
  gray: 'bg-muted-foreground',
  red: 'bg-destructive',
  orange: 'bg-chart-5',
  amber: 'bg-warning',
  green: 'bg-success',
  teal: 'bg-brand',
  blue: 'bg-info',
  purple: 'bg-chart-3',
  pink: 'bg-chart-4',
};

export const VIEW_LABEL_IDS: Readonly<Record<TrackingView, string>> = {
  active: 'tracking.view-active',
  'awaiting-validation': 'tracking.view-awaiting-validation',
  'on-the-way': 'tracking.view-on-the-way',
  delivered: 'tracking.view-delivered',
  all: 'tracking.view-all',
};

export const PAYOUT_LABEL_IDS: Readonly<Record<PayoutFilter, string>> = {
  awaiting: 'tracking.payout-awaiting',
  paid: 'tracking.payout-paid',
  withdrawn: 'tracking.payout-withdrawn',
};

export const DELIVERY_TYPE_LABEL_IDS: Readonly<Record<string, string>> = {
  home: 'tracking.delivery-home',
  stopdesk: 'tracking.delivery-stopdesk',
};
