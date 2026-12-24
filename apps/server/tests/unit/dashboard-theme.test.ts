import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DASHBOARD_THEME } from '../../src/config/dashboard-theme.vite';

type Tokens = Readonly<Record<string, string>>;
type Rgb = readonly [number, number, number];

const root = resolve(__dirname, '../../../..');
const fromDashboard = createRequire(createRequire(__filename).resolve('@vendure/dashboard/plugin'));
const stock = fromDashboard('@vendure-io/design-tokens') as { lightTheme: Tokens; darkTheme: Tokens };
const SCHEMES = {
  light: { ...stock.lightTheme, ...DASHBOARD_THEME.light },
  dark: { ...stock.darkTheme, ...DASHBOARD_THEME.dark },
} as Readonly<Record<'light' | 'dark', Tokens>>;

/** The dots both plugins paint a status with; a dashboard's model is not importable from here, so its text is read. */
const DOT_TOKENS = ['plugins/order-ops/dashboard/model/colors.ts', 'plugins/tracking/dashboard/model/statuses.ts'].map(
  (file): Tokens =>
    Object.fromEntries(
      [...readFileSync(join(root, file), 'utf8').matchAll(/^ {2}(\w+): 'bg-([\w-]+)',$/gm)].map(
        ([, name = '', token = '']) => [name, token] as const,
      ),
    ),
);

/** OKLab of `oklch(L C H)`. */
function labOf(tokens: Tokens, name: string): Rgb {
  const [, lightness, chroma, hue] = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(tokens[name] ?? '') ?? [];
  if (hue === undefined) throw new Error(`${name} is no opaque oklch colour: ${tokens[name] ?? 'missing'}`);
  const angle = (Number(hue) * Math.PI) / 180;
  return [Number(lightness), Number(chroma) * Math.cos(angle), Number(chroma) * Math.sin(angle)];
}

/** Linear sRGB, by the OKLab definition. */
function rgbOf([l, a, b]: Rgb): Rgb {
  const p = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const q = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const r = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (value: number): number => Math.min(1, Math.max(0, value));
  return [
    clamp(4.0767416621 * p - 3.3077115913 * q + 0.2309699292 * r),
    clamp(-1.2684380046 * p + 2.6097574011 * q - 0.3413193965 * r),
    clamp(-0.0041960863 * p - 0.7034186147 * q + 1.707614701 * r),
  ];
}

/** WCAG 2.2 contrast of two linear colours. */
function contrast(one: Rgb, other: Rgb): number {
  const luminance = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const [low = 0, high = 0] = [luminance(one), luminance(other)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** `colour` at `alpha` over `under`, mixed in gamma-encoded sRGB as browsers do. */
function over(colour: Rgb, under: Rgb, alpha: number): Rgb {
  const encode = (x: number): number => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
  const decode = (x: number): number => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const mix = (at: 0 | 1 | 2): number => decode(encode(colour[at]) * alpha + encode(under[at]) * (1 - alpha));
  return [mix(0), mix(1), mix(2)];
}

describe.each(['light', 'dark'] as const)('the dashboard theme in %s (issue 599)', (scheme) => {
  const tokens = SCHEMES[scheme];
  const rgb = (name: string): Rgb => rgbOf(labOf(tokens, name));
  const surfaces = ['background', 'surface', 'surface-raised'];

  it('reads all nine dots of both plugins, painted alike', () => {
    expect(Object.keys(DOT_TOKENS[0] ?? {})).toHaveLength(9);
    expect(DOT_TOKENS[1]).toEqual(DOT_TOKENS[0]);
  });

  it.each(Object.entries(DOT_TOKENS[0] ?? {}))('shows the %s dot (%s) at 3:1 or more', (_name, token) => {
    for (const surface of surfaces) expect(contrast(rgb(token), rgb(surface)), surface).toBeGreaterThanOrEqual(3);
  });

  it('gives no two dots nearly the same colour', () => {
    const dots = Object.entries(DOT_TOKENS[0] ?? {});
    const alike = dots.flatMap(([name, token], index) =>
      dots
        .slice(index + 1)
        .filter(([, other]) => {
          const [one, two] = [labOf(tokens, token), labOf(tokens, other)];
          return Math.hypot(one[0] - two[0], one[1] - two[1], one[2] - two[2]) < 0.06;
        })
        .map(([other]) => `${name} and ${other}`),
    );
    expect(alike).toEqual([]);
  });

  it.each([
    ['warning-subtle-foreground', 'warning'],
    ['success-subtle-foreground', 'success'],
    ['destructive-subtle-foreground', 'destructive'],
  ])('writes %s on a %s badge at 4.5:1 or more', (words, tint) => {
    const alpha = scheme === 'dark' ? 0.2 : 0.1;
    for (const surface of surfaces) {
      expect(contrast(rgb(words), over(rgb(tint), rgb(surface), alpha)), surface).toBeGreaterThanOrEqual(4.5);
    }
  });
});
