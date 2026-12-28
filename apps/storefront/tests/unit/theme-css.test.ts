import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The theme's stylesheets, in the order theme.css imports them. */
const STYLESHEETS = ['tokens', 'layout', 'catalog', 'checkout', 'cart'];
const css = STYLESHEETS.map((name) =>
  readFileSync(new URL(`../../src/theme/styles/${name}.css`, import.meta.url), 'utf8'),
).join('\n');
const entry = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');

/** The declarations of the first rule whose selector list is exactly `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?:^|\\}|\\*/)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

describe('theme stylesheet', () => {
  it('imports every theme stylesheet, in order', () => {
    // Act
    const imported = [...entry.matchAll(/@import '\.\/styles\/([a-z-]+)\.css';/g)].map((match) => match[1]);
    // Assert
    expect(imported).toEqual(STYLESHEETS);
  });

  it('keeps the form text inputs inside the column, padding included, like the selects', () => {
    // Act
    const fields = ruleBody('.cod-form input,\n.cod-form select,\n.cod-form textarea');
    // Assert
    expect(fields).toMatch(/inline-size:\s*100%/);
    expect(fields).toMatch(/box-sizing:\s*border-box/);
  });

  it('shows a disabled button as disabled: faded, with a not-allowed cursor', () => {
    // Act
    const disabled = ruleBody(".button:disabled,\n.button[aria-disabled='true']");
    // Assert
    expect(disabled).toMatch(/opacity:\s*0?\.\d+/);
    expect(disabled).toMatch(/cursor:\s*not-allowed/);
  });

  it('lays a cart line out as image and name over one actions row, not as a product card in the card grid', () => {
    // Act
    const line = ruleBody('.cart-line');
    // Assert
    expect(css).not.toMatch(/\.cart-lines\s*\{[^}]*minmax\(10rem/);
    expect(css).not.toMatch(/\.gallery,\s*\.cart-lines/);
    expect(line).toMatch(/display:\s*grid/);
    expect(line).toMatch(/'image info'\s*'actions actions'/);
    expect(ruleBody('.cart-line-price')).toMatch(/margin-inline-start:\s*auto/);
  });

  it('puts the apply button beside the code field and gives the store buttons a secondary style', () => {
    // Act
    const entry = ruleBody('.discount-code-entry');
    const secondary = ruleBody('.theme-root .button-secondary');
    // Assert
    expect(entry).toMatch(/display:\s*flex/);
    expect(secondary).toMatch(/color:\s*var\(--color-primary\)/);
  });

  it('lets the form and the code row shrink to the column, so no field widens them past a phone screen', () => {
    // Act
    const form = ruleBody('.cod-form');
    const code = ruleBody('.discount-code');
    const input = ruleBody('.discount-code-entry input');
    // Assert
    expect(form).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(code).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(input).toMatch(/flex:\s*1 1 0(;|\s)/);
  });
});
