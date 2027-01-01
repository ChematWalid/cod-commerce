import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { PACKAGE_JOBS, workspacePackages, type PackagePart } from './package-parts';

interface PartedJob {
  strategy: { matrix: { include: PackagePart[] } };
  steps: { uses?: string; run?: string; with?: Record<string, string> }[];
}
interface SetupAction {
  runs: { steps: { uses?: string; with?: Record<string, string> }[] };
}

const repoRoot = resolve(__dirname, '../../..');
const readYaml = (path: string): unknown => parse(readFileSync(join(repoRoot, path), 'utf8'));
const { jobs } = readYaml('.github/workflows/ci.yml') as { jobs: Record<'typecheck' | 'unit', PartedJob> };
const packages = workspacePackages(repoRoot);
const names = packages.map(({ name }) => name);

const runsPackage = (command: string, name: string): boolean => {
  const filters = command.split(' ').slice(2);
  return filters.includes(`--filter=${name}`) || filters.every((f) => f.includes('=!') && f !== `--filter=!${name}`);
};

describe.each(PACKAGE_JOBS)('the $job job of ci.yml', ({ job, script, groups, parts }) => {
  it('has exactly the expected parts and runs their command', () => {
    expect(jobs[job].strategy.matrix.include).toEqual(parts);
    expect(jobs[job].steps.map(({ run }) => run)).toContain('${{ matrix.command }}');
  });

  it('runs every workspace package in exactly one part', () => {
    const commands = jobs[job].strategy.matrix.include.map(({ command }) => command);
    const timesRun = names.map((name) => [name, commands.filter((command) => runsPackage(command, name)).length]);

    expect(names.length).toBeGreaterThan(0);
    expect(timesRun.filter(([, times]) => times !== 1)).toEqual([]);
  });

  it('runs a package nobody has listed yet in the rest part', () => {
    const selected = parts.filter(({ command }) => runsPackage(command, '@cod/plugin-brand-new'));

    expect(selected.map(({ part }) => part)).toEqual(['rest']);
  });

  it('lists only packages that exist', () => {
    expect(groups.flat().filter((name) => !names.includes(name))).toEqual([]);
  });

  it('finds its script in every workspace package, since turbo skips a package without it', () => {
    expect(packages.filter(({ scripts }) => scripts?.[script] === undefined).map(({ name }) => name)).toEqual([]);
  });

  it('keeps a turbo cache per part, since parts sharing a key drop all but the first save', () => {
    const setup = jobs[job].steps.find(({ uses }) => uses === './.github/actions/setup');
    const action = readYaml('.github/actions/setup/action.yml') as SetupAction;
    const cache = action.runs.steps.find(({ uses }) => uses?.startsWith('actions/cache@'));
    const prefix = 'turbo-${{ runner.os }}-${{ github.job }}${{ inputs.cache-part }}-';

    expect(setup?.with?.['cache-part']).toBe('-${{ matrix.part }}');
    expect(cache?.with?.['key']).toBe(`${prefix}\${{ github.sha }}`);
    expect(cache?.with?.['restore-keys']?.trim()).toBe(prefix);
  });
});
