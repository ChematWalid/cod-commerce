import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the units of an ordered product', () => {
  it.each(['ar', 'en'])('never wrap away from the product name in %s', (language) => {
    const catalogue = readFileSync(resolve(__dirname, `../../dashboard/i18n/${language}.po`), 'utf8');

    expect(catalogue).toContain('msgid "spam.order-line"\nmsgstr "{units}\u00a0×\u00a0{product}"');
  });
});
