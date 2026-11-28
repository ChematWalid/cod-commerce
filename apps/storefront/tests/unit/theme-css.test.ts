import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/theme/theme.css', import.meta.url), 'utf8');

/** The declarations of the first rule whose selector list is exactly `selector`. */
function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp(`(?:^|\\}|\\*/)\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

describe('theme stylesheet', () => {
  it('keeps the form text inputs inside the column, padding included, like the selects', () => {
    // Act
    const fields = ruleBody('.cod-form input,\n.cod-form select,\n.cod-form textarea');
    // Assert
    expect(fields).toMatch(/inline-size:\s*100%/);
    expect(fields).toMatch(/box-sizing:\s*border-box/);
  });

  it('shows a disabled button as disabled: faded, with a not-allowed cursor', () => {
    // Act
    const disabled = ruleBody('.button:disabled');
    // Assert
    expect(disabled).toMatch(/opacity:\s*0?\.\d+/);
    expect(disabled).toMatch(/cursor:\s*not-allowed/);
  });

  it('lays a cart line out as one wrapping row, not as a product card in the card grid', () => {
    // Act
    const line = ruleBody('.cart-line');
    // Assert
    expect(css).not.toMatch(/\.cart-lines\s*\{[^}]*minmax\(10rem/);
    expect(css).not.toMatch(/\.gallery,\s*\.cart-lines/);
    expect(line).toMatch(/display:\s*flex/);
    expect(line).toMatch(/flex-wrap:\s*wrap/);
  });

  it('puts the apply button beside the code field and gives the store buttons a secondary style', () => {
    // Act
    const entry = ruleBody('.discount-code-entry');
    const secondary = ruleBody('.theme-root .button-secondary');
    // Assert
    expect(entry).toMatch(/display:\s*flex/);
    expect(secondary).toMatch(/color:\s*var\(--color-primary\)/);
  });
});
