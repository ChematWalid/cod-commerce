// Where the first load of Team -> Order distribution spends its time (coordinator question, P4.S4).
//
//   node P4.S4-timings.mjs <dashboard-url> <markdown-out> [<api-url> <owner-session> <channel-token>]
//
// A fresh browser context (cold cache) signs in as the demo owner, opens the page, waits for the mode field and records
// every finished request with its duration (`request.timing()`): the dashboard's scripts and styles apart from the API
// calls. With the api url, session and channel the three distribution endpoints are also timed from Node, warm, three
// times each. Appends a section to the markdown file. Needs DEMO_OWNER_PASSWORD; nothing secret is written.
/* global process, console, performance, fetch */
import { appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner } from '../../apps/server/tests/browser/dashboard-session.ts';
import { MODE_TEST_ID } from '../../plugins/distribution/dashboard/constants.ts';
import { root } from './lib/p3-s4-browser.mjs';

const [target, outFile, apiUrl, session, channel] = process.argv.slice(2);
if (!target || !outFile) throw new Error('usage: see the header of this file');
const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const base = target.replace(/\/$/, '');
const PATH = '/team/distribution';
const WAIT_MS = 90_000;
const WARM_CALLS = 3;
const ENDPOINTS = ['/orders/assignment-settings', '/orders/assignment-settings/summary', '/orders/assignment-rules'];
const MS = (n) => `${Math.round(n)} ms`;
const kindOf = (url) => (/[.]css(\?|$)/.test(url) ? 'css' : /[.]m?js(\?|$)/.test(url) ? 'js' : 'other');

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
await page.setViewportSize({ width: 1280, height: 800 });
await loginAsOwner(page, base, 'owner@demo.example.test');
const rows = [];
const pending = new Map();
page.on('requestfinished', async (request) => {
  const timing = request.timing();
  const response = await request.response();
  rows.push({
    url: request.url().replace(base, '').split('?')[0],
    method: request.method(),
    status: response?.status() ?? 0,
    ms: timing.responseEnd > 0 ? timing.responseEnd : 0,
    at: performance.now(),
    type: request.resourceType(),
  });
});
page.on('request', (request) => pending.set(request, performance.now()));
page.on('console', (m) => m.type() === 'error' && console.error(`console error: ${m.text().slice(0, 300)}`));
page.on('pageerror', (e) => console.error(`page error: ${String(e).slice(0, 300)}`));
const t0 = performance.now();
await page.goto(`${base}${PATH}`, { waitUntil: 'domcontentloaded' });
let shown = 'not shown';
try {
  await page.locator(`[data-testid="${MODE_TEST_ID}"]`).waitFor({ timeout: WAIT_MS });
  shown = MS(performance.now() - t0);
} catch {
  shown = `not shown within ${WAIT_MS / 1000} s`;
}
await page.waitForLoadState('networkidle').catch(() => undefined);
await browser.close();

const scripts = rows.filter((r) => kindOf(r.url) !== 'other' || r.type === 'script' || r.type === 'stylesheet');
const calls = rows.filter((r) => r.type === 'fetch' || r.type === 'xhr');
const sum = (list) => list.reduce((total, r) => total + r.ms, 0);
const line = (r) => `| \`${r.method} ${r.url}\` | ${r.status} | ${MS(r.ms)} |`;
let md = `## First load of ${PATH} (cold cache, fresh context)\n\nMode field visible after **${shown}** (from \`goto\`).\n\n`;
md += `### Dashboard scripts and styles: ${scripts.length} files, ${MS(sum(scripts))} summed (they load in parallel)\n\n| Request | Status | Duration |\n| --- | --- | --- |\n`;
md += `${[...scripts]
  .sort((a, b) => b.ms - a.ms)
  .slice(0, 8)
  .map(line)
  .join('\n')}\n\n(the 8 slowest)\n\n`;
md += `### API calls: ${calls.length}\n\n| Request | Status | Duration |\n| --- | --- | --- |\n${[...calls]
  .sort((a, b) => b.ms - a.ms)
  .map(line)
  .join('\n')}\n\n`;

if (apiUrl && session && channel) {
  md += `### The distribution endpoints from Node, warm (${WARM_CALLS} calls each)\n\n| Endpoint | Status | Calls |\n| --- | --- | --- |\n`;
  for (const path of ENDPOINTS) {
    const times = [];
    let status = 0;
    for (let i = 0; i < WARM_CALLS; i += 1) {
      const started = performance.now();
      const response = await fetch(`${apiUrl}${path}`, {
        headers: { Authorization: `Bearer ${session}`, 'vendure-token': channel },
      });
      await response.text();
      status = response.status;
      times.push(MS(performance.now() - started));
    }
    md += `| \`GET ${path}\` | ${status} | ${times.join(', ')} |\n`;
  }
}
appendFileSync(outFile, `${md}\n`);
console.log(md);
