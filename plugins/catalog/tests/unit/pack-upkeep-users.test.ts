import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '../../../..');
const NOT_PRODUCTION = /(^|\/)(tests|dist|node_modules|migrations|dashboard)\//;

const ownerOf = (file: string): string => file.split('/').slice(0, 2).join('/');

describe('who may reach the stores of a suspended business', () => {
  it('is catalog and catalog-packs alone, through CatalogPackUpkeep', () => {
    // Arrange
    const files = globSync(['plugins/**/*.ts', 'apps/server/src/**/*.ts'], {
      cwd: ROOT,
      exclude: (path) => NOT_PRODUCTION.test(`${path}/`),
    }).filter((file) => !NOT_PRODUCTION.test(file));

    // Act
    const naming = files.filter((file) => /\bCatalogPackUpkeep\b/.test(readFileSync(resolve(ROOT, file), 'utf8')));

    // Assert
    expect([...new Set(naming.map(ownerOf))].sort()).toEqual(['plugins/catalog', 'plugins/catalog-packs']);
  });
});
