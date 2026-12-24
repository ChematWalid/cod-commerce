// Dashboard part of scripts/evidence/P5.polish.sh.
//
//   node P5.polish-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The demo owner's screens that issues 596 and 599 name. Besides the pictures it measures: in Arabic every column starts
// at one edge, on a phone nothing touches the screen's edge, and a panel's close button is clear of its title.
/* global process, console, document, window, NodeFilter */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, finding, poCatalogue, proved, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['customers']);
const MIN_GUTTER = 8;
const EDGE_TOLERANCE = 2;

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });

/** Columns whose header and cells start at different edges, by the text's own rectangle, or the colour dot's before it. */
const crookedColumns = (page) =>
  page.evaluate((tolerance) => {
    const rtl = document.documentElement.dir === 'rtl';
    const startOf = (cell) => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const edges = [...cell.querySelectorAll('span[aria-hidden]')]
        .filter((dot) => dot.checkVisibility())
        .map((dot) => dot.getBoundingClientRect())
        .map((box) => (rtl ? -box.right : box.left));
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if (node.textContent.trim() === '' || !node.parentElement.checkVisibility()) continue;
        if (node.parentElement.closest('[data-slot="badge"], button') !== null) continue;
        if (node.parentElement.getBoundingClientRect().width <= 1) continue; // for screen readers only
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        edges.push(rtl ? -box.right : box.left);
      }
      return edges.length === 0 ? null : Math.min(...edges);
    };
    const crooked = new Set();
    for (const table of document.querySelectorAll('table')) {
      if (!table.checkVisibility()) continue;
      const heads = [...table.querySelectorAll('thead th')];
      for (const row of table.querySelectorAll('tbody tr')) {
        heads.forEach((head, at) => {
          const cell = row.children[at];
          if (cell === undefined || head.matches('.text-end') || head.offsetParent === null) return;
          const [one, two] = [startOf(head), startOf(cell)];
          if (one !== null && two !== null && Math.abs(one - two) > tolerance) crooked.add(head.innerText);
        });
      }
    }
    return [...crooked];
  }, EDGE_TOLERANCE);

/** Titles, fields and cards closer to a side of the screen than the gutter. */
const atTheEdge = (page) =>
  page.evaluate(
    (gutter) =>
      [...document.querySelectorAll('main :is(h1, input:not([aria-hidden]), textarea, li, [data-slot="card"])')]
        .filter((element) => element.checkVisibility())
        .map((element) => ({ name: element.tagName, box: element.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && (box.left < gutter || box.right > window.innerWidth - gutter))
        .map(({ name }) => name),
    MIN_GUTTER,
  );

async function snap(page, name, options = {}) {
  if (vp === 'desktop') {
    const crooked = await crookedColumns(page);
    if (crooked.length > 0) finding(`${name}-${tag}: columns with two edges: ${crooked.join(', ')}`);
    else proved('tables: the header and the cells of a column start at one edge');
  } else {
    const touching = await atTheEdge(page);
    if (touching.length > 0) finding(`${name}-${tag}: at the screen edge: ${touching.join(', ')}`);
    else proved('phone: titles, fields and cards keep the gutter');
  }
  await shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
}

async function filtersShot(page) {
  await open(page, '/cod-orders?tab=all');
  await byTestId(page, 'order-ops-more-filters').click();
  const panel = byTestId(page, 'order-ops-filter-panel');
  await panel.waitFor();
  await page.waitForTimeout(800); // the panel slides in
  const clear = await page.evaluate(() => {
    const [close, title] = ['sheet-close', 'sheet-title'].map((slot) =>
      document.querySelector(`[data-slot="${slot}"]`),
    );
    if (close === null || title === null) return null;
    const range = document.createRange();
    range.selectNodeContents(title);
    const [one, two] = [close.getBoundingClientRect(), range.getBoundingClientRect()];
    return one.right <= two.left || two.right <= one.left || one.bottom <= two.top || two.bottom <= one.top;
  });
  if (clear !== true)
    finding(`filters-panel-${tag}: the close button ${clear === null ? 'is missing' : 'covers the title'}`);
  else proved('filters: the close button is clear of the title');
  await snap(page, 'filters-panel', { whole: false });
}

async function customerShots(page) {
  await open(page, '/cod-orders/customers');
  await byTestId(page, 'customers-list').waitFor();
  const link = visible(page.getByRole('link', { name: /Nour Belaid/ }));
  await link.waitFor();
  await snap(page, 'customers-list');
  await link.click();
  await visible(page.getByText(T('customers.kpi-spent'), { exact: true })).waitFor();
  await snap(page, 'customer-detail');
}

async function distributionShot(page) {
  await open(page, '/team/distribution');
  await byTestId(page, 'distribution-rule-row').first().waitFor();
  await byTestId(page, 'distribution-load').waitFor();
  await snap(page, 'distribution');
}

async function statusShots(page) {
  await open(page, '/stores/active/settings/statuses');
  await byTestId(page, 'order-ops-status-row').first().waitFor();
  await snap(page, 'statuses');
  await byTestId(page, 'order-ops-status-add').click();
  await byTestId(page, 'order-ops-status-dialog').getByRole('textbox').first().waitFor();
  await page.waitForTimeout(800); // the dialog fades in
  await snap(page, 'status-dialog');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await snap(page, 'status-dialog-dark');
}

async function spamShot(page) {
  await open(page, '/stores/active/settings/spam');
  await byTestId(page, 'spam-rules-list').waitFor();
  await snap(page, 'spam-rules');
}

const browser = await chromium.launch();
try {
  const { page } = await signedIn(browser, {
    base,
    lang,
    vp,
    email: 'owner@demo.example.test',
    channelToken: facts.channelToken,
  });
  // Every step runs, so one run tells all that is broken; the driver's screenshot count then fails it.
  for (const step of [filtersShot, customerShots, distributionShot, spamShot, statusShots]) {
    await step(page).catch((error) => {
      console.error(`EVIDENCE FINDING: ${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
      process.exitCode = 1;
    });
  }
} finally {
  await browser.close();
}
