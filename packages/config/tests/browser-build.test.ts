import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, string>;
}
interface Job {
  env?: Record<string, string>;
  needs?: string[];
  if?: string;
  steps: Step[];
}

const { jobs } = parse(readFileSync(resolve(__dirname, '../../../.github/workflows/browser.yml'), 'utf8')) as {
  jobs: Record<'build' | 'browser', Job>;
};
const { build, browser: job } = jobs;
const stepsRun = (of: Job): string[] => of.steps.map((step) => step.run ?? '');
const runs = stepsRun(job);

describe('browser.yml build job', () => {
  it('builds the server, the dashboard and the storefront once, in the job every part waits for', () => {
    const commands = stepsRun(build);
    const server = commands.indexOf('pnpm build');
    const dashboard = commands.findIndex((run) => run.includes('build:dashboard'));

    expect(server).toBeGreaterThanOrEqual(0);
    expect(dashboard).toBeGreaterThan(server);
    expect(commands.findIndex((run) => run.includes('tar '))).toBeGreaterThan(dashboard);
    expect(runs.join('\n')).not.toMatch(/pnpm build|build:dashboard/);
    expect(job.needs).toEqual(['build']);
    expect(build.if).toBe(job.if);
    expect(build.env).toEqual(job.env);
  });

  it('hands the parts every built file the repository ignores, without dependencies or secrets files', () => {
    const pack = stepsRun(build).find((run) => run.includes('tar ')) ?? '';
    const upload = build.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
    const fetch = job.steps.find((step) => step.run?.includes('gh run download'));

    expect(pack).toContain('git ls-files --others --ignored --exclude-standard --directory');
    expect(pack).toContain('(node_modules|\\.turbo)/$');
    expect(pack).toContain('\\.env$');
    expect(upload?.with?.['name']).toBe('browser-build');
    expect(fetch?.run).toContain('--name browser-build');
  });
});
