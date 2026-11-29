// Browser part of scripts/evidence/P3.S4b.sh: the Arabic (RTL) and English stores on desktop 1280x800 and mobile
// 375x812, through the storefront's relay, the api and the siteverify stub.
//
//   node P3.S4b-screens.mjs <storefront-port> <out-dir> placed|received
//
// placed:   the filled checkout once the form has sent its abandoned checkout (the relay answered 200 abandoned), then
//           /success after a placed order, its number isolated left to right inside the sentence (refreshes the
//           P3.S4a `ar` success shots, whose `#` sat after the digits);
// received: run while the intake cannot write to Postgres (P3.S4b-spool.sh): the submit answers 202 and /success says
//           the order was received and its confirmation follows (D3424).
// Env: EV_STORES_JSON (lib/p3-s4-catalog.sh). Every failed check throws; each passed check is written to stderr once per
// kind (the README lists them), each PNG to stdout.
/* global process, document */
import { mkdirSync } from 'node:fs';
import { browserKit, catalogue, fail, factsFromEnv, forEveryStoreAndViewport, frame } from './lib/p3-s4-browser.mjs';

const [port, outDir, mode] = process.argv.slice(2);
if (!port || !outDir || !['placed', 'received'].includes(mode)) throw new Error('usage: see the header of this file');

const ABANDONED_WAIT_MS = 45_000;
const ABANDONED_PATH = '/api/store/abandoned-checkouts';
const PLACED = 201;
const RECEIVED = 202;
/** The order number inside its left-to-right isolate (LRI … PDI), so an Arabic sentence keeps the `#` before it. */
const ISOLATED_NUMBER = /⁦#\d{8}⁩/;

const facts = factsFromEnv();
const kit = browserKit({ port, outDir, facts });

/** The abandoned checkout the form sends once name, phone, wilaya and commune are valid (D3470). */
function abandonedSend(page) {
  return page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(ABANDONED_PATH), {
    timeout: ABANDONED_WAIT_MS,
  });
}

async function checkAbandoned(response, label) {
  if (response.status() !== 200) fail(`${label}: the abandoned checkout answered ${response.status()}`);
  // The form sends with `keepalive`, whose response body the browser's devtools protocol never hands over (reading it
  // waits forever); the relay's body is in api/storefront-relay-abandoned.md.
  const sent = response.request().postDataJSON();
  if (sent?.orderClient?.name !== facts.buyer.name || !Array.isArray(sent.orderItems))
    fail(`${label}: the abandoned checkout did not carry the buyer and the items`);
  if (JSON.stringify(sent).includes('total')) fail(`${label}: the abandoned checkout carried a total`);
  kit.note(
    'checkout: once name, phone, wilaya and commune were filled the form sent one abandoned checkout (buyer and items, no total) and the relay answered 200',
  );
}

async function placedScreens(page, store, name) {
  const t = catalogue(store.locale);
  await kit.recordTokens(page);
  const abandoned = abandonedSend(page);
  await kit.fillCheckout(page, store);
  await checkAbandoned(await abandoned, name('checkout-filled'));
  await frame(page, '#cod-form');
  await kit.shoot(page, store, name('checkout-filled'));
  const status = await kit.submit(page, name('success'));
  if (status !== PLACED) fail(`${name('success')}: the order answered ${status}, wanted ${PLACED}`);
  const numberLine = await page.getByTestId('order-number').innerText({ timeout: 30_000 });
  if (!ISOLATED_NUMBER.test(numberLine)) fail(`${name('success')}: '${numberLine}' does not isolate '#<number>'`);
  if (!(await page.evaluate(() => document.body.innerText)).includes(t['success.title']))
    fail(`${name('success')}: no '${t['success.title']}'`);
  kit.note('success: a placed order (201) shows its number as "#" and eight digits inside a left-to-right isolate');
  await kit.shoot(page, store, name('success'));
}

async function receivedScreens(page, store, name) {
  const t = catalogue(store.locale);
  await kit.recordTokens(page);
  await kit.fillCheckout(page, store);
  const status = await kit.submit(page, name('received'));
  if (status !== RECEIVED) fail(`${name('received')}: the order answered ${status}, wanted ${RECEIVED}`);
  // The shell is cached and server-rendered with the generic line; the browser swaps in the tab's own order on hydration.
  await page
    .waitForFunction((line) => document.body.innerText.includes(line), t['success.received'], { timeout: 30_000 })
    .catch(() => fail(`${name('received')}: no '${t['success.received']}'`));
  if ((await page.getByTestId('order-number').count()) !== 0)
    fail(`${name('received')}: a received order shows a number`);
  kit.note(
    'received: a spooled submit (202) opens /success with the localized "received, confirmation follows" and no number',
  );
  await kit.shoot(page, store, name('received'));
}

mkdirSync(outDir, { recursive: true });
await forEveryStoreAndViewport(facts, kit, mode === 'placed' ? placedScreens : receivedScreens);
