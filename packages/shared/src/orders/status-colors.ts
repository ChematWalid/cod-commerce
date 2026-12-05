/**
 * The nine colour names a custom status or cancel reason may take. Names only: the dashboard maps each to a theme
 * token, so no hex value is ever stored (data over constants, DESIGN.md).
 */
export const STATUS_COLORS = ['gray', 'red', 'orange', 'amber', 'green', 'teal', 'blue', 'purple', 'pink'] as const;

/** One of the {@link STATUS_COLORS}. */
export type StatusColor = (typeof STATUS_COLORS)[number];
