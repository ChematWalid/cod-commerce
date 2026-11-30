import { directionOf, type Section, type ThemePage, type Theme, type ThemeTokens } from '@cod/shared';
import type { CSSProperties, ReactNode } from 'react';
import { SECTION_REGISTRY, type SectionRegistry } from './registry';
import type { ThemePageData } from './section-props';

export type { ThemePageData } from './section-props';

/** Corner radius of each theme radius step; `0px`, not `0`, so `calc(var(--radius) * n)` stays a length. */
const RADIUS_VALUES: Readonly<Record<ThemeTokens['radius'], string>> = { none: '0px', sm: '0.375rem', lg: '1rem' };

/** Font stack of each theme font; `plex-arabic` is bundled with the storefront. */
const FONT_STACKS: Readonly<Record<ThemeTokens['font'], string>> = {
  'plex-arabic': "'IBM Plex Sans Arabic', ui-sans-serif, system-ui, sans-serif",
  system: 'ui-sans-serif, system-ui, sans-serif',
};

/** The label colours a primary-filled control can take: white, or the default theme's ink. */
const ON_PRIMARY_LIGHT = '#ffffff';
const ON_PRIMARY_DARK = '#1a1a1a';

/** WCAG relative luminance of a `#rrggbb` colour. */
function luminanceOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

const contrastOf = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/**
 * The label colour on a `primary` fill (buttons, the announcement bar): white or ink, whichever contrasts more, so a
 * light primary a merchant picks (P8) never leaves the order button unreadable.
 */
export function onPrimaryColorOf(primary: string): string {
  const fill = luminanceOf(primary);
  return contrastOf(fill, luminanceOf(ON_PRIMARY_LIGHT)) >= contrastOf(fill, luminanceOf(ON_PRIMARY_DARK))
    ? ON_PRIMARY_LIGHT
    : ON_PRIMARY_DARK;
}

/** An inline style made of CSS custom properties. */
type CustomPropertyStyle = CSSProperties & Readonly<Record<`--${string}`, string>>;

/** The theme tokens as CSS custom properties; colours are `#rrggbb` by schema, so nothing else reaches the CSS. */
function tokenStyle(tokens: ThemeTokens): CustomPropertyStyle {
  return {
    '--color-primary': tokens.colorPrimary,
    '--color-on-primary': onPrimaryColorOf(tokens.colorPrimary),
    '--color-text': tokens.colorText,
    '--color-background': tokens.colorBackground,
    '--radius': RADIUS_VALUES[tokens.radius],
    '--font-family': FONT_STACKS[tokens.font],
  };
}

function logSkippedSection(page: ThemePage, section: Section): void {
  console.warn(
    JSON.stringify({ level: 'warn', event: 'storefront.theme.section_skipped', page, sectionType: section.type }),
  );
}

function renderSection(page: ThemePage, section: Section, data: ThemePageData, registry: SectionRegistry): ReactNode {
  const Component = Object.hasOwn(registry, section.type) ? registry[section.type] : undefined;
  if (Component === undefined) {
    logSkippedSection(page, section);
    return null;
  }
  return (
    <div key={section.id} data-section={section.type} className={`section section-${section.type}`}>
      <Component section={section} data={data} />
    </div>
  );
}

/**
 * Renders a theme page: each section of `theme.pages[page]`, in the theme's order, through its registry component.
 * The order and the settings come from the theme data alone, so a theme swap needs no code change (D3207). A section
 * type without a component is skipped and logged, never a crash. The page carries the store's `lang` and `dir`
 * itself, so it is right even while the tenant path still names the store's previous language (D3221).
 */
export function renderPage(
  page: ThemePage,
  theme: Theme,
  data: ThemePageData,
  registry: SectionRegistry = SECTION_REGISTRY,
): ReactNode {
  return (
    <div
      className="theme-root"
      data-page={page}
      lang={data.locale}
      dir={directionOf(data.locale)}
      style={tokenStyle(theme.tokens)}
    >
      {theme.pages[page].map((section) => renderSection(page, section, data, registry))}
    </div>
  );
}
