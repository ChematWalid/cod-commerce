import { STATUS_COLORS, type StatusColor } from '@cod/shared';

/**
 * The dashboard theme token each colour name paints its swatch with (DESIGN.md §2: components read tokens, never a
 * value). The theme has no orange or pink token: orange takes the warm chart slot and pink the soft danger fill, so
 * the colour's name is always shown next to it.
 */
export const COLOR_SWATCH_CLASSES: Readonly<Record<StatusColor, string>> = {
  gray: 'bg-muted-foreground',
  red: 'bg-destructive',
  orange: 'bg-chart-5',
  amber: 'bg-warning',
  green: 'bg-success',
  teal: 'bg-brand',
  blue: 'bg-info',
  purple: 'bg-chart-3',
  pink: 'bg-destructive-subtle',
};

/** The catalogue id of each colour's name, shown beside its swatch so colour is never the only signal. */
export const COLOR_LABEL_IDS: Readonly<Record<StatusColor, string>> = {
  gray: 'order-ops.color-gray',
  red: 'order-ops.color-red',
  orange: 'order-ops.color-orange',
  amber: 'order-ops.color-amber',
  green: 'order-ops.color-green',
  teal: 'order-ops.color-teal',
  blue: 'order-ops.color-blue',
  purple: 'order-ops.color-purple',
  pink: 'order-ops.color-pink',
};

/** The colour a new status or reason starts with, and what an unknown stored value reads as: the first, neutral one. */
export const DEFAULT_STATUS_COLOR = STATUS_COLORS[0];

const isStatusColor = (value: string): value is StatusColor => (STATUS_COLORS as readonly string[]).includes(value);

/** The colour a row names; the API only stores the nine names, so anything else reads as the default. */
export const statusColorOf = (value: string): StatusColor => (isStatusColor(value) ? value : DEFAULT_STATUS_COLOR);
