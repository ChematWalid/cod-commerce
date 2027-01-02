import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPOSITORY = join(__dirname, '../../..');
const SHARED_PART = 'packages/shared/src/valkey/fail-fast-redis.ts';
const PROBE_WITH_ITS_OWN_TIMEOUT = 'plugins/platform-health/infrastructure/redis.probe.ts';
const STILL_TO_MOVE_ISSUE_434 = [
  'plugins/order-intake/infrastructure/spool-valkey.ts',
  'plugins/order-intake/infrastructure/valkey-replay-guard.ts',
  'plugins/order-intake/infrastructure/visitor-valkey.ts',
];

const filesSettingTheOfflineQueue = (): string[] =>
  execFileSync('git', ['grep', '-l', 'enableOfflineQueue', '--', 'plugins/*.ts', 'apps/*.ts', 'packages/shared/*.ts'], {
    cwd: REPOSITORY,
    encoding: 'utf8',
  })
    .trim()
    .split('\n');

describe('a Valkey client that fails fast', () => {
  it('is set up in one shared part, not again in each plugin', () => {
    expect(filesSettingTheOfflineQueue().sort()).toEqual(
      [SHARED_PART, PROBE_WITH_ITS_OWN_TIMEOUT, ...STILL_TO_MOVE_ISSUE_434].sort(),
    );
  });
});
