// The checks of scripts/ops/grafana-check.sh.
//   node grafana-check.mjs <grafana-url> <dashboards-dir> <datasource-uid> [shots-dir]
/* global process, console, fetch, setTimeout */
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [grafana, directory, datasource, shots] = process.argv.slice(2);
const START_TRIES = 240;
const failures = [];

async function get(path) {
  return fetch(`${grafana}${path}`).catch(() => undefined);
}

for (let tries = 0; (await get('/api/health'))?.ok !== true; tries += 1) {
  if (tries === START_TRIES) throw new Error('Grafana did not start');
  await new Promise((done) => setTimeout(done, 1000));
}

/** Panels, those of collapsed rows included. */
const panelsOf = (panels) => panels.flatMap((panel) => [panel, ...panelsOf(panel.panels ?? [])]);

async function checkQuery(where, expr) {
  const query = { refId: 'A', expr, range: true, datasource: { type: 'prometheus', uid: datasource } };
  const response = await fetch(`${grafana}/api/ds/query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      queries: [{ ...query, intervalMs: 60_000, maxDataPoints: 500 }],
      from: 'now-1h',
      to: 'now',
    }),
  });
  const body = await response.json();
  const error = body.results?.A?.error ?? (response.ok ? undefined : (body.message ?? `status ${response.status}`));
  if (error !== undefined) failures.push(`${where}: ${error}`);
}

const uids = [];
let queries = 0;
for (const file of readdirSync(directory).filter((name) => name.endsWith('.json'))) {
  const { uid } = JSON.parse(readFileSync(join(directory, file), 'utf8'));
  const response = await get(`/api/dashboards/uid/${uid}`);
  if (response?.ok !== true) {
    failures.push(`${file}: did not load`);
    continue;
  }
  uids.push(uid);
  const panels = panelsOf((await response.json()).dashboard.panels);
  for (const [panel, target] of panels.flatMap((each) => (each.targets ?? []).map((target) => [each, target]))) {
    const source = target.datasource?.uid ?? panel.datasource?.uid;
    if (source !== datasource) failures.push(`${file} "${panel.title}": data source ${source}`);
    await checkQuery(`${file} "${panel.title}"`, target.expr);
    queries += 1;
  }
}

if (shots) {
  const root = resolve(import.meta.dirname, '../..');
  const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
  mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  for (const uid of uids) {
    await page.goto(`${grafana}/d/${uid}?kiosk&from=now-15m&to=now`, { waitUntil: 'networkidle' });
    const height = await page.evaluate(() =>
      Math.max(900, ...[...globalThis.document.querySelectorAll('*')].map((e) => e.scrollHeight)),
    );
    await page.setViewportSize({ width: 1400, height: Math.min(height, 5000) });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: join(shots, `${uid}.png`) });
    await page.setViewportSize({ width: 1400, height: 900 });
  }
  await browser.close();
}

for (const failure of failures) console.error(failure);
console.log(`${uids.length} dashboards, ${queries} queries, ${failures.length} failure(s)`);
process.exit(failures.length === 0 && uids.length > 0 ? 0 : 1);
