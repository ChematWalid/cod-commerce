import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(__dirname, '../../..');
const catalogues = globSync('plugins/*/api/i18n/*.json', { cwd: repoRoot });

describe('the API message catalogues', () => {
  it('are found', () => {
    expect(catalogues.length).toBeGreaterThan(0);
  });

  it.each(catalogues)(
    '%s writes a placeholder as {name}: Vendure formats with ICU, which leaves {{ name }} as it is',
    (file) => {
      expect(readFileSync(resolve(repoRoot, file), 'utf8')).not.toContain('{{');
    },
  );
});
