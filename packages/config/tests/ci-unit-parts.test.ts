import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface UnitJob {
  strategy: { matrix: { include: { command: string }[] } };
  steps: { run?: string }[];
}

const workflow = parse(readFileSync(resolve(__dirname, '../../../.github/workflows/ci.yml'), 'utf8')) as {
  jobs: { unit: UnitJob };
};

describe('the unit job of ci.yml', () => {
  it('runs every package in one of its two parts: a filter and its exact negation', () => {
    // Arrange
    const { unit } = workflow.jobs;
    const [first = [], second = [], ...more] = unit.strategy.matrix.include.map(({ command }) => command.split(' '));
    const filtered = first.slice(2);

    // Assert
    expect(more).toEqual([]);
    expect(unit.steps.map(({ run }) => run)).toContain('${{ matrix.command }}');
    expect(first.slice(0, 2)).toEqual(['pnpm', 'test']);
    expect(filtered.length).toBeGreaterThan(0);
    for (const argument of filtered) expect(argument).toMatch(/^--filter=@cod\/[\w-]+$/);
    expect(second).toEqual(['pnpm', 'test', ...filtered.map((argument) => argument.replace('=', '=!'))]);
  });
});
