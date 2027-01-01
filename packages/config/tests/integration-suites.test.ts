import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import type { MatrixPart } from './integration-matrix';
import { runsPackage, workspacePackages } from './workspace-packages';

interface IntegrationWorkflow {
  jobs: { integration: { strategy: { matrix: { include: MatrixPart[] } } } };
}

const repoRoot = resolve(__dirname, '../../..');
const SUITE_FILE = /[.](int|e2e)[.]test[.]ts$/;
const NEW_FILE = 'tests/integration/brand-new.int.test.ts';

const ci = parse(readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8')) as IntegrationWorkflow;
const parts = ci.jobs.integration.strategy.matrix.include;

const suiteFilesIn = (dir: string): string[] =>
  existsSync(join(dir, 'tests'))
    ? readdirSync(join(dir, 'tests'), { recursive: true, encoding: 'utf8' })
        .filter((file) => SUITE_FILE.test(file))
        .map((file) => `tests/${file}`)
    : [];

const suites = workspacePackages(repoRoot)
  .filter(({ scripts }) => scripts?.['test:integration'] !== undefined)
  .map(({ name, dir }) => ({ name, files: suiteFilesIn(dir) }));

const filesRunBy = (command: string, files: readonly string[]): string[] => {
  const vitestArgs = command.split(' -- ')[1]?.split(' ') ?? [];
  const named = vitestArgs.filter((arg) => !arg.startsWith('--'));
  const [shard = 1, shardCount = 1] = (/--shard=(\d+)\/(\d+)/.exec(command) ?? []).slice(1).map(Number);

  return files
    .filter((file) => named.length === 0 || named.some((name) => file.includes(name)))
    .filter((file) => !vitestArgs.includes(`--exclude=${file}`))
    .filter((_, index) => index % shardCount === shard - 1);
};

const timesRun = (name: string, files: readonly string[], file: string): number =>
  parts.filter(({ command }) => runsPackage(command, name) && filesRunBy(command, files).includes(file)).length;

describe('integration suites', () => {
  it('gives every package with a test:integration script a test file, since vitest fails without one', () => {
    expect(suites.length).toBeGreaterThan(0);
    expect(suites.filter(({ files }) => files.length === 0).map(({ name }) => name)).toEqual([]);
  });

  it.each(suites)('runs every test file of $name in exactly one part, a new one included', ({ name, files }) => {
    const withNewFile = [...files, NEW_FILE];

    expect(withNewFile.filter((file) => timesRun(name, withNewFile, file) !== 1)).toEqual([]);
  });

  it('runs a package nobody has listed yet in the others part', () => {
    const selected = parts.filter(({ command }) => runsPackage(command, '@cod/plugin-brand-new'));

    expect(selected.map(({ part }) => part)).toEqual(['others']);
  });

  it('names only test files that exist', () => {
    const missing = parts.flatMap(({ command }) => {
      const files = suites.find(({ name }) => runsPackage(command, name))?.files ?? [];
      return (command.match(/(?<= |--exclude=)tests\/\S+/g) ?? []).filter((file) => !files.includes(file));
    });

    expect(missing).toEqual([]);
  });

  it('runs the suites of a shared part one at a time, since their test servers listen on one port', () => {
    const shared = parts.filter(({ command }) => command.split(' --filter=@').length > 2);

    expect(shared.length).toBeGreaterThan(0);
    expect(shared.filter(({ command }) => !command.includes('--concurrency=1'))).toEqual([]);
  });
});
