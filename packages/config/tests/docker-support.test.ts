import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const repoRoot = resolve(__dirname, '../../..');
const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

describe('scripts/docker-entrypoint.sh', () => {
  const entrypoint = read('scripts/docker-entrypoint.sh');

  it('runs the storefront role from the standalone server on 3001', () => {
    expect(entrypoint).toMatch(
      /storefront\)\s+PORT=3001 HOSTNAME=0\.0\.0\.0 exec node apps\/storefront\/\.next\/standalone\/apps\/storefront\/server\.js/,
    );
  });

  it('execs a given command instead of the ROLE dispatch (kamal app exec, one-off tasks)', () => {
    expect(entrypoint).toMatch(/if \[ "\$#" -gt 0 \]; then\s+exec "\$@"/);
  });

  it('preloads OpenTelemetry with --require when the image carries the preload', () => {
    expect(entrypoint).toContain('--require');
    expect(entrypoint).not.toContain('NODE_OPTIONS');
  });
});

describe('scripts/docker-healthcheck.sh', () => {
  const healthcheck = read('scripts/docker-healthcheck.sh');

  it('probes /readyz of the api and worker roles through the server healthcheck', () => {
    expect(healthcheck).toMatch(/api \| worker\)\s+exec node apps\/server\/dist\/healthcheck\.js/);
  });

  it('probes the storefront on 3001 and passes for migrate', () => {
    expect(healthcheck).toContain('http://127.0.0.1:3001/readyz');
    expect(healthcheck).toMatch(/migrate\)\s+exit 0/);
  });
});

describe('.dockerignore', () => {
  const ignored = read('.dockerignore').split('\n');

  it('keeps env files, git metadata and local caches out of the build context', () => {
    expect(ignored).toEqual(expect.arrayContaining(['.git', '.env', '**/.env', '**/.env.*', '**/node_modules']));
  });

  // `COPY . .` in the build stage would otherwise take Kamal secrets files (the rehearsal writes one while it runs),
  // OpenTofu variable files and the Ansible vault and inventory into the build context (#315 item 4).
  it('keeps deploy secrets files out of the build context', () => {
    expect(ignored).toEqual(
      expect.arrayContaining([
        '.kamal/secrets*',
        '!.kamal/secrets.example',
        '**/*.tfvars',
        'infra/ansible/group_vars/*/vault.yml',
        'infra/ansible/inventory/staging.yml',
      ]),
    );
  });

  it.each([
    '**/*.tfstate',
    '**/*.tfstate.*',
    '**/.terraform',
    '**/*.tfplan',
    '**/backend.hcl',
    '**/*.env',
    '**/.envrc',
  ])('keeps %s out too: git ignores such files because they hold secrets or server state', (pattern) => {
    expect(ignored).toContain(pattern);
  });
});

interface ComposeService {
  build?: { args?: Record<string, string> };
  environment?: Record<string, string>;
  stop_grace_period?: string;
}

describe('docker-compose.yml app roles', () => {
  const compose = parse(read('docker-compose.yml'), { merge: true }) as { services: Record<string, ComposeService> };
  const storefront = compose.services['storefront'];

  it('passes NEXT_DEPLOYMENT_ID to the image build only', () => {
    expect(storefront?.build?.args?.['NEXT_DEPLOYMENT_ID']).toBe('${NEXT_DEPLOYMENT_ID:-local}');
    // A runtime value could differ from the one the assets were built with; the image ENV is the only source.
    expect(Object.keys(storefront?.environment ?? {})).not.toContain('NEXT_DEPLOYMENT_ID');
  });

  it('passes the static files prefix to the build, which the standalone output embeds', () => {
    expect(storefront?.build?.args?.['STOREFRONT_ASSET_PREFIX']).toBe('${STOREFRONT_ASSET_PREFIX:-}');
  });

  it.each([
    ['api', '35s'],
    ['storefront', '35s'],
    ['worker', '75s'],
  ])('gives %s a %s stop grace, above its drain deadline (ADR 0013)', (service, grace) => {
    expect(compose.services[service]?.stop_grace_period).toBe(grace);
  });

  it('keeps a constant deployment id out of the root .env.example', () => {
    // A constant id makes a rebuilt storefront read the previous build's App Shell from the persistent Valkey.
    expect(read('.env.example')).not.toMatch(/^NEXT_DEPLOYMENT_ID=/m);
  });

  it('builds the verify-stack image with the commit id, marked dirty for an uncommitted tree', () => {
    const script = read('scripts/verify-stack.sh');
    const exportLine = script.search(/^export NEXT_DEPLOYMENT_ID\b/m);

    expect(exportLine).toBeGreaterThan(-1);
    expect(script).toContain('git rev-parse --short HEAD');
    expect(script).toContain('git status --porcelain');
    expect(exportLine).toBeLessThan(script.indexOf('docker compose build'));
  });
});
