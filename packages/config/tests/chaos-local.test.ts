import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(__dirname, '../../..');
const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

const CHAOS = 'scripts/ops/chaos-local.sh';
const STEPS = 'scripts/ops/chaos-local-steps.sh';
const EVIDENCE = 'scripts/evidence/P3.S5a.sh';
/** The scripts that each start a compose stack of their own; their published host ports must never collide. */
const STACK_SCRIPTS = [CHAOS, 'scripts/ops/image-check.sh', 'scripts/ops/k6-check.sh'] as const;

const hostPortsOf = (script: string): string[] =>
  [...read(script).matchAll(/\b[A-Z_]+_HOST_PORT=(\d+)/g)].map((match) => match[1] ?? '');

describe('local chaos checks (P3.S5a Task 11)', () => {
  it('runs on its own compose project and refuses any other before tearing down volumes', () => {
    const chaos = read(CHAOS);

    expect(chaos).toContain('export COMPOSE_PROJECT_NAME=cod-chaos ');
    expect(chaos).toMatch(/\[\[ "\$COMPOSE_PROJECT_NAME" == cod-chaos \]\] \|\| \{/);
    expect(chaos).not.toMatch(/COMPOSE_PROJECT_NAME=cod\b(?!-)/);
  });

  it('never traces and never prints the environment', () => {
    for (const script of [CHAOS, STEPS, EVIDENCE]) {
      const body = read(script);
      expect(body).not.toMatch(/^\s*set -[a-z]*x/m);
      expect(body).not.toMatch(/^\s*(env|printenv)\s*$/m);
    }
  });

  it('publishes host ports no other stack script uses', () => {
    const chaosPorts = new Set(hostPortsOf(CHAOS));
    const others = STACK_SCRIPTS.filter((script) => script !== CHAOS).flatMap(hostPortsOf);

    expect(chaosPorts.size).toBeGreaterThan(0);
    others.forEach((port) => {
      expect(chaosPorts.has(port)).toBe(false);
    });
  });

  it('checks the three outages the plan names, each as a recorded expectation', () => {
    const chaos = read(CHAOS);
    const steps = read(STEPS);

    expect(chaos).toMatch(/chaos_valkey\nchaos_worker\nchaos_postgres\n/);
    expect(steps).toContain('docker compose stop valkey');
    expect(steps).toContain('docker compose stop worker');
    expect(steps).toContain('pg_terminate_backend(pid)');
    expect(steps.match(/\bexpect "/g)?.length ?? 0).toBeGreaterThanOrEqual(7);
  });

  it('reads the outbox backlog with the same query as the outbox_pending gauge', () => {
    const gaugeQuery = read('plugins/platform-outbox/infrastructure/outbox-due-scan.ts');

    expect(gaugeQuery).toContain(`FROM "outbox_event" WHERE "status" = 'pending'`);
    expect(read(CHAOS)).toContain("SELECT count(*) FROM outbox_event WHERE status = 'pending'");
  });

  it('runs every step of the session evidence and keeps going after a failed one', () => {
    const evidence = read(EVIDENCE);

    expect(evidence).toContain('readonly ALL_STEPS="image restore k6 otel scrub chaos"');
    expect(evidence).toContain('|| status=FAIL');
    expect(evidence).toContain('IC_SKIP_BUILD=');
  });
});
