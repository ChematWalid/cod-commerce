import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Manifest {
  name: string;
  scripts?: Record<string, string>;
}

export interface WorkspacePackage extends Manifest {
  dir: string;
}

export const workspacePackages = (repoRoot: string): WorkspacePackage[] =>
  ['apps', 'packages', 'plugins']
    .flatMap((root) => readdirSync(join(repoRoot, root)).map((name) => join(repoRoot, root, name)))
    .filter((dir) => existsSync(join(dir, 'package.json')))
    .map((dir) => ({ ...(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest), dir }));

export const runsPackage = (command: string, name: string): boolean => {
  const filters = command.split(' ').filter((word) => word.startsWith('--filter='));
  return filters.includes(`--filter=${name}`) || filters.every((f) => f.includes('=!') && f !== `--filter=!${name}`);
};
