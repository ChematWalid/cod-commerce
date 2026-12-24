import { readdirSync } from 'node:fs';
import { join, parse } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the shared source files', () => {
  it('has no .json beside a .ts of the same name, which ts-node loads in its place (#516)', () => {
    // Arrange
    const files = readdirSync(join(__dirname, '../src'), { recursive: true, encoding: 'utf8' });
    const modules = new Set(files.filter((file) => file.endsWith('.ts')));

    // Act
    const shadowing = files.filter((file) => {
      const { dir, name, ext } = parse(file);
      return ext === '.json' && modules.has(join(dir, `${name}.ts`));
    });

    // Assert
    expect(shadowing).toEqual([]);
  });
});
