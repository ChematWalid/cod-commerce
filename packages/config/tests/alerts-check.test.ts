import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = resolve(__dirname, '../../..');
const bin = mkdtempSync(join(tmpdir(), 'fake-docker-'));

afterAll(() => {
  rmSync(bin, { recursive: true, force: true });
});

/** Runs the CI job's script with a `docker` that fails whenever promtool is asked to `failing`. */
function checkWith(failing: 'check' | 'test' | 'never'): number | null {
  writeFileSync(join(bin, 'docker'), `#!/bin/sh\ncase "$*" in *" ${failing} rules "*) exit 1 ;; esac\n`);
  chmodSync(join(bin, 'docker'), 0o755);
  const env = { ...process.env, PATH: `${bin}:${process.env['PATH'] ?? ''}` };
  return spawnSync('scripts/ops/alerts-check.sh', { cwd: root, env }).status;
}

describe('the alerts CI job', () => {
  it('runs the alert check script', () => {
    const ci = parse(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')) as {
      jobs: Record<string, { steps: { run?: string }[] }>;
    };

    expect(ci.jobs['alerts']?.steps.map((step) => step.run)).toContain('scripts/ops/alerts-check.sh');
    expect(() => execFileSync('test', ['-x', join(root, 'scripts/ops/alerts-check.sh')])).not.toThrow();
  });

  it('goes red on an invalid rule or a failing rule test, and only then', () => {
    expect(checkWith('never')).toBe(0);
    expect(checkWith('check')).not.toBe(0);
    expect(checkWith('test')).not.toBe(0);
  });
});
