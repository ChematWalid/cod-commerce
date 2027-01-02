import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { unitPreset } from '../vitest/unit';
import { vendurePreset } from '../vitest/vendure';

const repoRoot = resolve(__dirname, '../../..');
const suites = execFileSync('git', ['ls-files', '--', '*vitest*.config.ts'], { cwd: repoRoot, encoding: 'utf8' })
  .trim()
  .split('\n')
  .map((file) => ({ file, source: readFileSync(join(repoRoot, file), 'utf8') }));
const suitesWhere = (holds: (source: string) => boolean): string[] =>
  suites.filter(({ source }) => holds(source)).map(({ file }) => file);

describe('a test that checks nothing', () => {
  it('fails under the shared presets', () => {
    expect(unitPreset.test?.expect?.requireAssertions).toBe(true);
    expect(vendurePreset.test?.expect?.requireAssertions).toBe(true);
  });

  it('is let through by no suite, neither by a setting of its own nor by leaving the preset out', () => {
    expect(suites.length).toBeGreaterThan(0);
    expect(suitesWhere((source) => /requireAssertions: (?!true\b)/.test(source))).toEqual([]);
    expect(
      suitesWhere((source) => /\bexpect: /.test(source) && !/requireAssertions: true|[pP]reset.*\.expect/.test(source)),
    ).toEqual([]);
    expect(suitesWhere((source) => !/Preset\b|from '.*vitest\.browser\.config'/.test(source))).toEqual([]);
  });
});
