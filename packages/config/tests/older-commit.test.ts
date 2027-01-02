import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SCRIPT = resolve(__dirname, '../../../scripts/ops/is-older-commit.sh');
const ELSEWHERE = '0123456789abcdef0123456789abcdef01234567';

describe('scripts/ops/is-older-commit.sh', () => {
  let repository: string;
  let older: string;
  let newer: string;
  let squashed: string;

  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', '-c', 'core.hooksPath=/dev/null', ...args],
      {
        cwd: repository,
        encoding: 'utf8',
      },
    ).trim();

  const commit = (message: string): string => {
    git('commit', '--allow-empty', '-q', '-m', message);
    return git('rev-parse', 'HEAD');
  };

  const isOlder = (candidate: string, running: string): boolean =>
    spawnSync('bash', [SCRIPT, candidate, running], { cwd: repository }).status === 0;

  beforeAll(() => {
    repository = mkdtempSync(join(tmpdir(), 'older-commit-'));
    git('init', '-q', '-b', 'main');
    const start = commit('start');
    git('switch', '-q', '-c', 'phase/P1');
    older = commit('first session');
    newer = commit('second session');
    git('switch', '-q', 'main');
    git('reset', '-q', '--hard', start);
    squashed = commit('the phase, squashed');
  });

  afterAll(() => {
    rmSync(repository, { recursive: true, force: true });
  });

  it('tells a commit that the running one already contains', () => {
    expect(isOlder(older, newer)).toBe(true);
  });

  it('lets a newer commit, and the same one again, be deployed', () => {
    expect([isOlder(newer, older), isOlder(newer, newer)]).toEqual([false, false]);
  });

  it('lets main be deployed over the phase branch it was squashed from', () => {
    expect(isOlder(squashed, newer)).toBe(false);
  });

  it('holds back nothing when the running commit is unknown here', () => {
    expect(isOlder(older, ELSEWHERE)).toBe(false);
  });
});
