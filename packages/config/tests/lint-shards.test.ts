import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(__dirname, '../../..');

describe('scripts/ci/lint.sh', () => {
  it('lints every chunk exactly once over the three lint jobs', () => {
    // Arrange: an eslint that only prints its targets
    const bin = mkdtempSync(join(tmpdir(), 'lint-'));
    writeFileSync(join(bin, 'eslint'), '#!/bin/sh\necho "linted $*" | sed "s/--[a-z-]*warnings=0 --cache //"\n', {
      mode: 0o755,
    });
    const env = { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` };
    const linted = (...args: string[]): string[] =>
      execFileSync('bash', ['scripts/ci/lint.sh', ...args], { cwd: repoRoot, env, encoding: 'utf8' })
        .split('\n')
        .filter((line) => line.startsWith('linted '));

    // Act
    const whole = linted();
    const sharded = ['1/3', '2/3', '3/3'].flatMap((shard) => linted(shard));

    // Assert
    expect(whole.length).toBeGreaterThan(3);
    expect(sharded.sort()).toEqual(whole.sort());
  });
});
