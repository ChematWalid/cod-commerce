import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const workflowsDir = resolve(__dirname, '../../../.github/workflows');

const ATTEMPT_MINUTES = 1;
const TRACE_WITH_DEFAULT_REDACTION = { GIT_TRACE_CURL: '1', GIT_TRACE_CURL_NO_DATA: '1' };
const RETRY_CONDITION = "steps.checkout.outcome == 'failure'";

interface Step {
  id?: string;
  if?: string;
  uses?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
  'timeout-minutes'?: number;
  'continue-on-error'?: boolean;
}
interface Job {
  steps?: Step[];
}

const isCheckout = (step: Step | undefined): boolean => step?.uses?.startsWith('actions/checkout@') ?? false;

const jobsThatCheckOut = readdirSync(workflowsDir)
  .filter((file) => /\.ya?ml$/.test(file))
  .flatMap((file) => {
    const { jobs } = parse(readFileSync(join(workflowsDir, file), 'utf8')) as { jobs: Record<string, Job> };
    return Object.entries(jobs).map(([name, job]) => ({ job: `${file} ${name}`, steps: job.steps ?? [] }));
  })
  .filter(({ steps }) => steps.some(isCheckout));

describe('a hung checkout (issue 806)', () => {
  it('finds the jobs that check out', () => {
    expect(jobsThatCheckOut.map(({ job }) => job)).toContain('ci.yml stack');
  });

  it.each(jobsThatCheckOut)('$job stops a silent checkout and tries once more', ({ steps }) => {
    const [first, retry, ...others] = steps.filter(isCheckout);

    expect(others).toEqual([]);
    expect(steps.indexOf(retry as Step)).toBe(steps.indexOf(first as Step) + 1);
    expect(first).toMatchObject({
      id: 'checkout',
      'timeout-minutes': ATTEMPT_MINUTES,
      'continue-on-error': true,
      env: TRACE_WITH_DEFAULT_REDACTION,
    });
    expect(first?.if).toBeUndefined();
    expect(retry).toEqual({
      if: RETRY_CONDITION,
      uses: first?.uses,
      ...(first?.with && { with: first.with }),
      'timeout-minutes': ATTEMPT_MINUTES,
      env: first?.env,
    });
  });
});
