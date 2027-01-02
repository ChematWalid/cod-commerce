import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Job {
  needs?: string[];
  if?: string;
  permissions?: Record<string, string>;
  steps?: { run?: string }[];
}

const workflow = readFileSync(resolve(__dirname, '../../../.github/workflows/browser.yml'), 'utf8');
const browser = parse(workflow) as { jobs: Record<string, Job> };
const reportJob = (): Job => {
  const job = browser.jobs['report-red-run'];
  if (job === undefined) throw new Error('job report-red-run is missing');
  return job;
};

describe('a red browser run on main', () => {
  const report = reportJob();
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
