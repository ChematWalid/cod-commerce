import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG_LOAD_TIMEOUT_MS, eslintAsCi, lint, lintSource, lintWith, loadConfig, repoRoot } from './lint-fixtures';

const RULE = 'cod-carrier/no-own-connection';
const CARRIER = 'plugins/carrier-__lint_fixture__';
const ADAPTER = `${CARRIER}/infrastructure/x.adapter.ts`;
const FIXTURE = 'carrier-own-connection.ts.txt';

const MODULES = ['http', 'https', 'http2', 'net', 'tls'].flatMap((name) => [name, `node:${name}`]);
const CLIENTS = ['undici', 'undici/types', 'axios', 'got', 'got/dist/source'];

/** Every other way to a connection of one's own. */
const ESCAPES = [
  ['a global fetch', "export const a = fetch('https://api.example.dz');"],
  ['a fetch passed on', 'export const client = { send: fetch };'],
  ['globalThis.fetch', "export const a = globalThis.fetch('https://api.example.dz');"],
  ["global['fetch']", "export const a = global['fetch']('https://api.example.dz');"],
  ['a destructured fetch', 'const { fetch: send } = globalThis;\nexport { send };'],
  ['a dynamic import', "export const a = import('node:https');"],
  ['a dynamic import in backticks', 'export const a = import(`https`);'],
  ['a computed dynamic import', 'export const a = (name: string): unknown => import(name);'],
  ['a require', "export const a = require('https');"],
  ['a computed require', 'export const a = (name: string): unknown => require(name);'],
  ['an import-equals', "import https = require('node:https');\nexport const a = https;"],
  ['a re-export', "export { request } from 'node:https';"],
  ['a star re-export', "export * from 'axios';"],
  ['a hand-made require', "import { createRequire } from 'node:module';\nexport const a = createRequire;"],
  ['process.getBuiltinModule', "export const a = process.getBuiltinModule('https');"],
] as const;

/** What an adapter really does. */
const ALLOWED = `import type { CarrierCall } from '@cod/shared';
import { createHash } from 'node:crypto';
export const digest = createHash('sha256');
export const ask = (call: CarrierCall): unknown => call.http.request('https://api.example.dz', { method: 'GET' });
export const fetchParcels = (repository: { fetch: () => unknown }): unknown => repository.fetch();
export const local = (fetch: () => unknown): unknown => fetch();
`;

describe('a carrier adapter opens no connection of its own (D5122)', () => {
  beforeAll(async () => {
    await loadConfig();
    await eslintAsCi.calculateConfigForFile(`${repoRoot}/${ADAPTER}`);
  }, CONFIG_LOAD_TIMEOUT_MS);

  it('fires exactly as `pnpm lint` runs, in every layer', async () => {
    for (const layer of ['domain', 'application', 'infrastructure', 'api']) {
      expect(await lintWith(eslintAsCi, FIXTURE, `${CARRIER}/${layer}/x.ts`)).toContain(RULE);
    }
    expect(await lint(FIXTURE, `${CARRIER}/x.plugin.ts`)).toContain(RULE);
  });

  it.each([...MODULES, ...CLIENTS])('refuses an import of %s', async (module) => {
    const source = `import * as client from '${module}';\nexport const a = client;\n`;

    expect(await lintSource(source, ADAPTER)).toContain(RULE);
  });

  it.each(ESCAPES)('refuses %s', async (_name, source) => {
    expect(await lintSource(`${source}\n`, ADAPTER)).toContain(RULE);
  });

  it("allows the call's own client, other modules and unrelated names", async () => {
    expect(await lintSource(ALLOWED, ADAPTER)).not.toContain(RULE);
  });

  it.each([`${CARRIER}/tests/unit/x.test.ts`, 'plugins/carriers/infrastructure/guarded-carrier-http.ts'])(
    'leaves %s outside the gate',
    async (file) => {
      expect(await lint(FIXTURE, file)).not.toContain(RULE);
    },
  );
});
