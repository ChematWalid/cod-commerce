import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forbiddenLintExceptions } from '../gates/lint-exceptions';

const repoRoot = resolve(__dirname, '../../..');
const OFF = 'eslint-disable';
const INLINE = 'eslint';

describe('a comment that switches a lint rule off', () => {
  it.each([
    [`// ${OFF}-next-line no-restricted-imports`, ['switches off no-restricted-imports']],
    [`x(); // ${OFF}-line boundaries/dependencies -- just this once`, ['switches off boundaries/dependencies']],
    [`/* ${OFF} no-restricted-syntax */`, ['switches off no-restricted-syntax']],
    [`/* ${OFF}\n  max-params,\n  complexity\n*/`, ['switches off complexity']],
    [`// ${OFF}-next-line max-params, max-lines -- long`, ['switches off max-lines']],
    [`// ${OFF}-next-line`, ['switches off every rule']],
    [`/* ${OFF} */`, ['switches off every rule']],
    [`/* ${OFF} -- a reason but no rule */`, ['switches off every rule']],
    [`/* ${INLINE} max-lines: "off" */`, ['sets rules in a comment']],
  ])('is refused: %s', (source, problems) => {
    expect(forbiddenLintExceptions(source)).toEqual(problems);
  });

  it.each([
    `// ${OFF}-next-line max-params -- one argument per column`,
    `/* ${OFF} @typescript-eslint/no-require-imports -- CommonJS */`,
    '/* eslint-enable max-params */',
    '// eslint reads this file',
  ])('is accepted: %s', (source) => {
    expect(forbiddenLintExceptions(source)).toEqual([]);
  });

  it('names an allowed rule everywhere in the repository', () => {
    const files = execFileSync(
      'git',
      [
        'ls-files',
        '--',
        '*.ts',
        '*.tsx',
        '*.mts',
        '*.cts',
        '*.js',
        '*.mjs',
        '*.cjs',
        ':!packages/config/tests/fixtures',
      ],
      { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    )
      .trim()
      .split('\n');
    const problems = files.flatMap((file) =>
      forbiddenLintExceptions(readFileSync(join(repoRoot, file), 'utf8')).map((problem) => `${file} ${problem}`),
    );

    expect(files.length).toBeGreaterThan(1000);
    expect(problems).toEqual([]);
  });
});
