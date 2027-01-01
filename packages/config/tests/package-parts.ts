import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PackagePart {
  part: number | 'rest';
  command: string;
}

export interface WorkspacePackage {
  name: string;
  scripts?: Record<string, string>;
}

type PackageGroups = readonly (readonly string[])[];

const TYPECHECK_GROUPS: PackageGroups = [
  [
    '@cod/plugin-order-ops',
    '@cod/plugin-order-intake',
    '@cod/plugin-carriers',
    '@cod/plugin-tracking',
    '@cod/plugin-returns',
    '@cod/plugin-inventory',
    '@cod/plugin-finance',
    '@cod/plugin-distribution',
    '@cod/plugin-customers',
    '@cod/plugin-spam',
  ],
  [
    '@cod/server',
    '@cod/plugin-catalog',
    '@cod/plugin-catalog-import',
    '@cod/plugin-catalog-packs',
    '@cod/plugin-collections-rules',
    '@cod/plugin-offers',
    '@cod/plugin-delivery-pricing',
    '@cod/plugin-team',
    '@cod/plugin-rbac',
    '@cod/plugin-auth',
    '@cod/plugin-simulator',
  ],
];

const UNIT_GROUPS: PackageGroups = [
  ['@cod/server', '@cod/plugin-order-intake', '@cod/plugin-catalog'],
  ['@cod/shared', '@cod/config', '@cod/plugin-order-ops', '@cod/plugin-offers'],
  [
    '@cod/plugin-tracking',
    '@cod/plugin-carriers',
    '@cod/plugin-inventory',
    '@cod/plugin-returns',
    '@cod/plugin-finance',
  ],
  [
    '@cod/plugin-carrier-ecotrack',
    '@cod/plugin-carrier-yalidine',
    '@cod/plugin-carrier-zr',
    '@cod/plugin-carrier-maystro',
    '@cod/plugin-carrier-elogistia',
    '@cod/plugin-carrier-osen',
    '@cod/plugin-carrier-ecom',
    '@cod/plugin-carrier-zimou',
    '@cod/plugin-catalog-import',
    '@cod/plugin-collections-rules',
  ],
];

const partsOf = (script: string, groups: PackageGroups): PackagePart[] => [
  ...groups.map((names, index) => ({
    part: index + 1,
    command: ['pnpm', script, ...names.map((name) => `--filter=${name}`)].join(' '),
  })),
  { part: 'rest', command: ['pnpm', script, ...groups.flat().map((name) => `--filter=!${name}`)].join(' ') },
];

export const PACKAGE_JOBS = [
  { job: 'typecheck', script: 'typecheck', groups: TYPECHECK_GROUPS, parts: partsOf('typecheck', TYPECHECK_GROUPS) },
  { job: 'unit', script: 'test', groups: UNIT_GROUPS, parts: partsOf('test', UNIT_GROUPS) },
] as const;

export const workspacePackages = (repoRoot: string): WorkspacePackage[] =>
  ['apps', 'packages', 'plugins']
    .flatMap((root) => readdirSync(join(repoRoot, root)).map((name) => join(repoRoot, root, name, 'package.json')))
    .filter((path) => existsSync(path))
    .map((path) => JSON.parse(readFileSync(path, 'utf8')) as WorkspacePackage);
