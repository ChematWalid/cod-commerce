import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const workflowsDir = resolve(__dirname, '../../../.github/workflows');

interface Workflow {
  env?: Record<string, string>;
  jobs: Record<string, { steps?: { uses?: string }[] }>;
}

const readWorkflow = (file: string): Workflow => parse(readFileSync(join(workflowsDir, file), 'utf8')) as Workflow;

const checksOut = (file: string): boolean =>
  Object.values(readWorkflow(file).jobs)
    .flatMap((job) => job.steps ?? [])
    .some((step) => step.uses?.startsWith('actions/checkout@'));

const checkoutWorkflows = readdirSync(workflowsDir)
  .filter((file) => /\.ya?ml$/.test(file))
  .filter(checksOut);

describe('a stalled checkout download (issue 806)', () => {
  it('finds the workflows that check out', () => {
    expect(checkoutWorkflows).toContain('ci.yml');
  });

  it.each(checkoutWorkflows)('%s makes git give up on a stalled transfer, so checkout retries it', (file) => {
    expect(readWorkflow(file).env).toMatchObject({
      GIT_HTTP_LOW_SPEED_LIMIT: '1000',
      GIT_HTTP_LOW_SPEED_TIME: '60',
    });
  });
});
