import type { vendureDashboardPlugin } from '@vendure/dashboard/vite';

/** The `theme` option of the dashboard plugin (3.8.1 does not export its type by name). */
type DashboardThemeOptions = NonNullable<Parameters<typeof vendureDashboardPlugin>[0]['theme']>;

/**
 * The merchant dashboard's colours and radius (DESIGN.md §2, "Dashboard"): a warm neutral canvas, white raised cards,
 * an ink primary (the black pill) and a green brand accent, in light and dark. Keys are the dashboard's design-token
 * names; any token not named here keeps the dashboard's default. The status and chart colours named here also paint the
 * status dots, so each is 3:1 or more on the canvas and on a card, and no two dots look alike (issue 599).
 */
export const DASHBOARD_THEME: DashboardThemeOptions = {
  light: {
    radius: '0.5rem',
    background: 'oklch(0.965 0.004 100)',
    foreground: 'oklch(0.18 0 0)',
    surface: 'oklch(0.985 0.003 100)',
    'surface-raised': 'oklch(1 0 0)',
    overlay: 'oklch(1 0 0)',
    'card-foreground': 'oklch(0.18 0 0)',
    'popover-foreground': 'oklch(0.18 0 0)',
    primary: 'oklch(0.2 0 0)',
    'primary-foreground': 'oklch(0.98 0 0)',
    brand: 'oklch(0.47 0.1 165)',
    'brand-foreground': 'oklch(0.98 0 0)',
    'muted-foreground': 'oklch(0.45 0.005 100)',
    border: 'oklch(0.89 0.004 100)',
    input: 'oklch(0.89 0.004 100)',
    'control-border': 'oklch(0.6 0.005 100)',
    ring: 'oklch(0.47 0.1 165)',
    warning: 'oklch(0.62 0.18 85)',
    'chart-4': 'oklch(0.6 0.2 350)',
    'chart-5': 'oklch(0.6 0.17 50)',
    sidebar: 'oklch(0.945 0.004 100)',
    'sidebar-foreground': 'oklch(0.28 0 0)',
    'sidebar-primary': 'oklch(0.2 0 0)',
    'sidebar-primary-foreground': 'oklch(0.98 0 0)',
    'sidebar-accent': 'oklch(0.995 0 0)',
    'sidebar-accent-foreground': 'oklch(0.18 0 0)',
    'sidebar-border': 'oklch(0.89 0.004 100)',
    'sidebar-ring': 'oklch(0.47 0.1 165)',
  },
  dark: {
    radius: '0.5rem',
    background: 'oklch(0.16 0.004 160)',
    foreground: 'oklch(0.93 0.003 100)',
    surface: 'oklch(0.18 0.004 160)',
    'surface-raised': 'oklch(0.21 0.004 160)',
    overlay: 'oklch(0.23 0.004 160)',
    'card-foreground': 'oklch(0.93 0.003 100)',
    'popover-foreground': 'oklch(0.95 0.003 100)',
    primary: 'oklch(0.95 0.003 100)',
    'primary-foreground': 'oklch(0.18 0 0)',
    brand: 'oklch(0.72 0.12 165)',
    'brand-foreground': 'oklch(0.16 0.004 160)',
    'muted-foreground': 'oklch(0.7 0.005 100)',
    ring: 'oklch(0.72 0.12 165)',
    success: 'oklch(0.6 0.15 145)',
    info: 'oklch(0.6 0.15 250)',
    'chart-3': 'oklch(0.6 0.15 310)',
    'chart-4': 'oklch(0.7 0.18 350)',
    'chart-5': 'oklch(0.7 0.16 50)',
    sidebar: 'oklch(0.14 0.004 160)',
    'sidebar-foreground': 'oklch(0.85 0.003 100)',
    'sidebar-primary': 'oklch(0.95 0.003 100)',
    'sidebar-primary-foreground': 'oklch(0.18 0 0)',
    'sidebar-accent': 'oklch(0.22 0.004 160)',
    'sidebar-accent-foreground': 'oklch(0.95 0.003 100)',
    'sidebar-border': 'oklch(0.26 0.004 160)',
    'sidebar-ring': 'oklch(0.72 0.12 165)',
  },
};
