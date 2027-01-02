import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const repoRoot = resolve(__dirname, '../../..');
const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

interface Step {
  id?: string;
  'timeout-minutes'?: number;
  uses?: string;
  run?: string;
  if?: string;
  name?: string;
  env?: Record<string, string>;
  with?: Record<string, string>;
}
interface MatrixPart {
  part: string;
  command: string;
  preload: string;
}
interface Job {
  name?: string;
  env?: Record<string, string>;
  strategy?: { 'fail-fast'?: boolean; matrix?: { include?: MatrixPart[] } };
  needs?: string[];
  permissions?: Record<string, string>;
  if?: string;
  services?: Record<string, { image?: string }>;
  'timeout-minutes'?: number;
  steps?: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  jobs: Record<string, Job>;
}
interface CompositeAction {
  runs: { steps: Step[] };
}

const ci = parse(read('.github/workflows/ci.yml')) as Workflow;
const browser = parse(read('.github/workflows/browser.yml')) as Workflow;
const compositeAction = parse(read('.github/actions/setup/action.yml')) as CompositeAction;

const jobOf = (workflow: Workflow, name: string): Job => {
  const job = workflow.jobs[name];
  if (job === undefined) throw new Error(`job ${name} is missing`);
  return job;
};

/** Every `uses:` of a workflow's jobs, plus those of the composite action its jobs call. */
const allUses = (workflow: Workflow, action: CompositeAction): string[] =>
  [...Object.values(workflow.jobs).flatMap((job) => job.steps ?? []), ...action.runs.steps]
    .map((step) => step.uses)
    .filter((uses): uses is string => uses !== undefined);

/** The dashboard browser suite takes about 28 minutes of test time (measured 2027-01-02), so it runs in six parts (#739). */
const DASHBOARD_SHARDS = 6;
const EXPECTED_BROWSER_PARTS: readonly MatrixPart[] = [
  ...Array.from({ length: DASHBOARD_SHARDS }, (_, index) => ({
    part: `dashboard-${String(index + 1)}`,
    command: `pnpm --filter @cod/server test:browser --shard=${String(index + 1)}/${String(DASHBOARD_SHARDS)}`,
    preload: '',
  })),
  {
    part: 'storefront',
    command: 'pnpm --filter @cod/storefront test:smoke && pnpm --filter @cod/storefront test:browser',
    preload: '',
  },
  {
    part: 'exchange',
    command: 'pnpm --filter @cod/server test:exchange',
    preload: '--require ./apps/server/tests/browser/exchange-carrier.cjs',
  },
];

const UPLOADED = /server\/test-results\/\*\.png\n.*storefront.*\.png\n.*server\/test-results\/api\/\*\.md/;

/** The `actions/cache` the composite setup action already pins: one version of it in the repository. */
const compositeCacheUses = (): string | undefined =>
  compositeAction.runs.steps.find((step) => step.uses?.startsWith('actions/cache@'))?.uses;

/** The three steps of the browser download (version, cache, install) and whether they run in that order. */
function playwrightSteps(job: Job): { version: Step; cache: Step; install: Step; order: boolean[] } {
  const steps = job.steps ?? [];
  const find = (match: (step: Step) => boolean): Step => {
    const step = steps.find(match);
    if (step === undefined) throw new Error('a Playwright step is missing');
    return step;
  };
  const version = find(
    (step) => (step.run ?? '').includes('playwright-core@') && (step.run ?? '').includes('pnpm-lock.yaml'),
  );
  const cache = find((step) => (step.uses ?? '').startsWith('actions/cache@'));
  const install = find((step) => (step.run ?? '').includes('playwright-core install chromium-headless-shell'));
  const order = [steps.indexOf(cache) > steps.indexOf(version), steps.indexOf(install) > steps.indexOf(cache)];
  return { version, cache, install, order };
}

const stepsRun = (job: Job): string[] =>
  (job.steps ?? []).map((step) => step.run).filter((run): run is string => run !== undefined);

describe('a red browser run on main', () => {
  const report = jobOf(browser, 'report-red-run');
  const [step] = report.steps ?? [];

  it('is reported when the build or a browser part did not succeed, a part cut at its time limit included', () => {
    expect(report.needs).toEqual(['build', 'browser']);
    expect(report.if).toContain("needs.build.result != 'success' || needs.browser.result != 'success'");
    expect(report.if).not.toContain('failure()');
  });

  it('is reported for main only, and not for a run a person cancelled or an evidence run', () => {
    expect(report.if).toContain("github.ref == 'refs/heads/main'");
    expect(report.if).toContain('!cancelled()');
    expect(report.if).toContain("needs.build.result != 'skipped'");
  });

  it('comments on the open issue with its label, or opens one, and may write nothing else', () => {
    expect(report.permissions).toEqual({ issues: 'write' });
    expect(step?.run).toContain('gh issue list --label "$LABEL" --state open');
    expect(step?.run).toContain('gh issue comment "$open"');
    expect(step?.run).toContain('gh issue create --label "$LABEL"');
  });

  it('gives no other job the right to write issues', () => {
    const others = Object.entries(browser.jobs).filter(([name]) => name !== 'report-red-run');

    expect(others.filter(([, job]) => job.permissions?.['issues'] !== undefined)).toEqual([]);
  });
});

describe('browser.yml', () => {
  const job = jobOf(browser, 'browser');
  const build = jobOf(browser, 'build');
  const runs = stepsRun(job);
  const index = (needle: string): number => (job.steps ?? []).findIndex((step) => step.run?.includes(needle));

  it('runs on push to main and the phase branches, nightly and by hand, never on pull requests (ADR 0001 section 6, ADR 0018)', () => {
    expect(Object.keys(browser.on).sort()).toEqual(['push', 'schedule', 'workflow_dispatch']);
    expect(browser.on['push']).toEqual({ branches: ['main', 'phase/**'] });
    expect(browser.on['schedule']).toEqual([{ cron: '0 2 * * *' }]);
    expect(read('.github/workflows/browser.yml')).not.toMatch(/pull_request/);
  });

  it('has the build job, the browser job and the on-demand evidence job, with mailpit, postgres and valkey service containers, the last two pinned like the integration job', () => {
    const integration = jobOf(ci, 'integration');

    expect(Object.keys(browser.jobs)).toEqual(['build', 'browser', 'report-red-run', 'evidence']);
    expect(Object.keys(job.services ?? {}).sort()).toEqual(['mailpit', 'postgres', 'valkey']);
    expect(job.services?.['postgres']?.image).toBe(integration.services?.['postgres']?.image);
    expect(job.services?.['valkey']?.image).toBe(integration.services?.['valkey']?.image);
  });

  it('starts the compose object storage with the placeholder keys before the seed and the api (P2.S1 uploads, P3.S2)', () => {
    const garage = index('docker compose --env-file .env.example up -d --wait garage');

    expect(garage).toBeGreaterThanOrEqual(0);
    expect(garage).toBeLessThan(index('apps/server/dist/main-api.js'));
    // The seed uploads the demo product images, and the browser reaches the signed links on the public endpoint (D2208).
    expect(garage).toBeLessThan(index('apps/server/dist/main-seed-demo.js'));
    expect(job.env?.['S3_PUBLIC_ENDPOINT']).toBe('http://localhost:3900');
    expect(job.env?.['S3_ENDPOINT']).toBe('http://localhost:3900');
    expect(read('.env.example')).toContain(`S3_ACCESS_KEY=${job.env?.['S3_ACCESS_KEY'] ?? 'missing'}`);
    expect(read('.env.example')).toContain(`S3_SECRET_KEY=${job.env?.['S3_SECRET_KEY'] ?? 'missing'}`);
    expect(read('.env.example')).toContain(`S3_BUCKET_PRIVATE=${job.env?.['S3_BUCKET_PRIVATE'] ?? 'missing'}`);
  });

  it('sets the Garage bucket CORS right after the object storage starts, before the api (D2208)', () => {
    const garage = index('docker compose --env-file .env.example up -d --wait garage');

    expect(index('node scripts/garage-cors.mjs')).toBe(garage + 1);
    expect(index('node scripts/garage-cors.mjs')).toBeLessThan(index('apps/server/dist/main-api.js'));
  });

  it('proves against the real Garage that a presigned PUT with a larger body than signed is refused with 403 (D2208)', () => {
    const probe = index('node scripts/check-presigned-put.mjs');

    expect(probe).toBeGreaterThan(index('node scripts/garage-cors.mjs'));
    expect(probe).toBeLessThan(index('${{ matrix.command }}'));
    expect(read('scripts/check-presigned-put.mjs')).toContain('PRESIGNED-PUT-OK');
  });

  it('signs the probe with the built adapter, so it covers the server signer (D2279)', () => {
    expect(index('node scripts/check-presigned-put.mjs')).toBeGreaterThan(index('tar -xf'));
    expect(read('scripts/check-presigned-put.mjs')).toContain(
      'plugins/catalog-import/dist/infrastructure/garage-object-storage.js',
    );
  });

  it('runs an evidence script only when dispatched with one, instead of the browser parts, never in the shell line', () => {
    const evidence = jobOf(browser, 'evidence');

    expect(job.if).toBe("github.event_name != 'workflow_dispatch' || inputs.evidence == 'none'");
    expect(evidence.if).toBe("github.event_name == 'workflow_dispatch' && inputs.evidence != 'none'");
    expect(stepsRun(evidence).join('\n')).not.toContain('${{ inputs.');
  });

  it('stays inside the ADR 0001 time budget', () => {
    expect(build['timeout-minutes']).toBeLessThanOrEqual(10);
    expect(job['timeout-minutes']).toBeLessThanOrEqual(10);
  });

  it('splits the tests into the dashboard shards, the storefront and the exchange walk, each its own ten-minute part', () => {
    expect(job.strategy?.['fail-fast']).toBe(false);
    expect(job.strategy?.matrix?.include).toEqual(EXPECTED_BROWSER_PARTS);
    expect(job.name).toContain('${{ matrix.part }}');
    expect((job.steps ?? []).filter((step) => step.run === '${{ matrix.command }}')).toHaveLength(1);
  });

  it('loads the test-only carrier into the api and the worker of the exchange part only', () => {
    const preloaded = job.strategy?.matrix?.include?.filter(({ preload }) => preload !== '');
    const starts = runs.filter((run) => /dist\/main-(api|worker)\.js/.test(run));

    expect(preloaded?.map(({ part }) => part)).toEqual(['exchange']);
    expect(starts).toHaveLength(2);
    for (const start of starts) expect(start).toContain('${{ matrix.preload }} apps/server/dist/main-');
    expect(read('.github/workflows/browser.yml').match(/exchange-carrier/g)).toHaveLength(1);
  });

  it('keeps the test-only carrier out of the server source and the image', () => {
    const src = join(repoRoot, 'apps/server/src');
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((file) => join(src, file))
      .filter((file) => statSync(file).isFile());

    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => readFileSync(file, 'utf8').includes('exchange-carrier'))).toEqual([]);
    expect(read('Dockerfile')).not.toContain('exchange-carrier');
    expect(read('Dockerfile')).toContain('/out/server/tests');
  });

  it('sets up, installs the browser, unpacks the build, migrates, starts the api and the storefront, waits, tests, in that order', () => {
    const steps = job.steps ?? [];
    const order = [
      steps.findIndex((step) => step.uses === './.github/actions/setup'),
      index('playwright-core install chromium-headless-shell'),
      index('tar -xf'),
      index('apps/server/dist/main-migrate.js'),
      index('setsid'),
      index('wait_http 200 http://localhost:3100/readyz'),
      index('wait_http 200 http://127.0.0.1:3001/livez'),
      index('${{ matrix.command }}'),
    ];

    expect(order.every((position) => position >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('caches the browser download by the locked playwright-core version, and installs it on a miss only (D119)', () => {
    const { version, cache, install, order } = playwrightSteps(job);

    expect(order).toEqual([true, true]);
    expect(cache.uses).toBe(compositeCacheUses());
    expect(cache.with?.['path']).toBe('~/.cache/ms-playwright');
    expect(cache.with?.['key']).toBe(`playwright-\${{ runner.os }}-\${{ steps.${version.id ?? ''}.outputs.version }}`);
    expect(install.if).toBe(`steps.${cache.id ?? ''}.outputs.cache-hit != 'true'`);
    expect(install['timeout-minutes']).toBe(5);
    expect(runs.join('\n')).not.toMatch(/--with-deps|install-deps/);
  });

  it('gives the api the internal HMAC keys and an active kid that is one of them (D111)', () => {
    const keys = job.env?.['INTERNAL_HMAC_KEYS'] ?? '';

    expect(keys).toMatch(/^[a-z0-9-]{1,16}:.{32,}$/);
    expect(keys.split(',').map((entry) => entry.split(':')[0])).toContain(job.env?.['INTERNAL_HMAC_ACTIVE_KID']);
  });

  it('migrates as ROLE=migrate and serves the api on 3100, through the loopback services', () => {
    expect(runs.join('\n')).toMatch(
      /ROLE=migrate node --env-file-if-exists=\.env apps\/server\/dist\/main-migrate\.js/,
    );
    expect(runs.join('\n')).toMatch(/ROLE=api API_PORT=3100 setsid node [^\n]*apps\/server\/dist\/main-api\.js/);
    expect(runs.join('\n')).toMatch(/wait_http 200 http:\/\/localhost:3100\/dashboard\//);
  });

  it('starts the storefront detached on 3001 after the api, and waits for its /livez before testing it', () => {
    const start = index('@cod/storefront start');
    const wait = index('wait_http 200 http://127.0.0.1:3001/livez');

    expect(start).toBeGreaterThan(index('setsid node'));
    expect(runs.join('\n')).toMatch(/setsid pnpm --filter @cod\/storefront start > storefront\.log 2>&1 &/);
    expect(wait).toBeGreaterThanOrEqual(start);
    expect(wait).toBeLessThan(index('${{ matrix.command }}'));
  });

  it('gives the storefront the job valkey, the build deployment id and a non-secret environment', () => {
    const step = (job.steps ?? []).find((candidate) => candidate.run?.includes('@cod/storefront start'));
    const env = { ...job.env, ...step?.env };

    expect(env['REDIS_URL']).toBe('redis://localhost:6379');
    expect(env['APP_ENV']).toBe('development');
    expect(env['NEXT_DEPLOYMENT_ID']).toBe('ci-${{ github.sha }}');
    expect(env['NEXT_DEPLOYMENT_ID']).toBe(
      (build.steps ?? []).find((candidate) => candidate.run === 'pnpm build')?.env?.['NEXT_DEPLOYMENT_ID'],
    );
  });

  it('shows both server logs when a step fails', () => {
    const show = (job.steps ?? []).find((step) => step.if === 'failure()' && step.run?.includes('storefront.log'));
    expect(show?.run).toContain('tail -n 200 api.log');
    expect(show?.run).toContain('tail -n 200 storefront.log');
  });

  it('uploads the screenshots even when the tests fail, by an action pinned by SHA, one artifact per part', () => {
    const upload = (job.steps ?? []).find((step) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.uses).toBe('actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9');
    expect(upload?.if).toBe('always()');
    const { name, path } = upload?.with ?? {};
    expect(name).toContain('${{ matrix.part }}');
    expect(path).toMatch(UPLOADED);
  });

  it('pins every action by commit SHA and uses no secrets', () => {
    for (const uses of allUses(browser, compositeAction)) {
      expect(uses).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$|^\.\//);
    }
    expect(read('.github/workflows/browser.yml')).not.toMatch(/secrets\./);
  });

  it('uses the same checkout SHA as ci.yml', () => {
    const checkout = (workflow: Workflow): string | undefined =>
      (jobOf(workflow, Object.keys(workflow.jobs)[0] ?? '').steps ?? []).find((step) =>
        step.uses?.startsWith('actions/checkout@'),
      )?.uses;

    expect(checkout(browser)).toBe(checkout(ci));
  });
});
