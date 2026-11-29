// __ENV (the `-e NAME=value` options) is a k6 runtime global.
/* global __ENV */
import exec from 'k6/execution';
import { check, fail } from 'k6';
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';
import { cartQuoteBody, intakeBody, intakeOutcomeOf, syntheticPhone } from './lib/intake.js';
import { countServerError, getPage, productSlugsOf } from './lib/storefront.js';
import { summaryFiles } from './lib/summary.js';
import { storeTargetOf } from './lib/target.js';

/**
 * Flash sale (ADR 0009 addendum): one store, one hot product, a burst of parallel order submits. It records the
 * intake p95; lock waits come from Postgres during the run (`pg_stat_statements` / slow-query report). Every
 * submit creates a real order or hold, so it runs only against a synthetic test store (`SYNTHETIC_STORE=1`).
 *
 * The bodies follow the shared contracts (`storefrontCartQuoteBodySchema`, `publicOrderDraftSchema`). The run posts
 * from one origin IP without the edge (D3515), so past the (store, IP) and store buckets intake answers held 201s
 * (`track: null`, D3410): placed, held and spooled (202) all count as success and are reported apart.
 *
 *   scripts/ops/tool.sh k6 run -e ORIGIN=… -e STORE_HOST=… -e SYNTHETIC_STORE=1 [-e PEAK=50] ops/k6/flash-sale.js
 */
if (__ENV.SYNTHETIC_STORE !== '1') {
  throw new Error('flash-sale creates real orders: set SYNTHETIC_STORE=1 only for a synthetic test store');
}

const target = storeTargetOf(__ENV);
const PEAK = Number(__ENV.PEAK ?? '50');
const HOLD = __ENV.HOLD ?? '20s';
const PLACE = { provinceCode: __ENV.WILAYA ?? '16', townOns: __ENV.TOWN_ONS ?? '1601' };
/** The relay refuses a POST whose Origin is not the store host (same-origin only), as a browser sends it. */
const STORE_ORIGIN = `${target.origin.startsWith('https:') ? 'https' : 'http'}://${target.host}`;
const JSON_HEADERS = { Host: target.host, Origin: STORE_ORIGIN, 'Content-Type': 'application/json' };
/** What the relay answers an empty draft: the route is live and validates its body. */
const PROBE_REFUSED = 400;

if (!(PEAK > 0)) throw new Error('PEAK must be a positive number');

const intakeDuration = new Trend('intake_duration', true);
const intakeUnexpected = new Counter('intake_unexpected');
/** Intake answers by outcome: placed (201 with a number), held (201, `track: null`) and spooled (202). */
const intakeOutcomes = {
  placed: new Counter('intake_placed'),
  held: new Counter('intake_held'),
  spooled: new Counter('intake_spooled'),
};

export const options = {
  scenarios: {
    burst: {
      executor: 'ramping-arrival-rate',
      startRate: 0,
      timeUnit: '1s',
      preAllocatedVUs: PEAK,
      maxVUs: PEAK * 4,
      stages: [
        { target: PEAK, duration: '5s' },
        { target: PEAK, duration: HOLD },
        { target: 0, duration: '5s' },
      ],
    },
  },
  thresholds: {
    server_errors: ['count==0'],
    intake_unexpected: ['count==0'],
    intake_duration: ['p(95)<2000'],
  },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

/** @param {string} path @param {unknown} body @param {string} name */
function post(path, body, name) {
  const response = http.post(`${target.origin}${path}`, JSON.stringify(body), {
    headers: JSON_HEADERS,
    tags: { name },
  });
  countServerError(response, name);
  return response;
}

function hotVariantId() {
  const slug = __ENV.PRODUCT_SLUG ?? productSlugsOf(target, 1)[0];
  if (slug === undefined) fail(`the store ${target.host} lists no product: flash sale needs one`);
  const response = getPage(target, `/api/store/product/${encodeURIComponent(slug)}`, 'store api product');
  const product = /** @type {{ variants: Array<{ id: string }> }} */ (response.json());
  const variant = product.variants[0];
  if (variant === undefined) fail(`the product ${slug} has no visible variant`);
  return variant.id;
}

export function setup() {
  const probe = http.post(`${target.origin}/api/store/orders`, '{}', {
    headers: JSON_HEADERS,
    tags: { name: 'intake probe' },
  });
  if (probe.status !== PROBE_REFUSED) {
    fail(
      `POST /api/store/orders answered ${String(probe.status)} to an empty draft, expected ${String(PROBE_REFUSED)}`,
    );
  }
  return { variantId: hotVariantId() };
}

/** @param {{ variantId: string }} data */
export default function submit(data) {
  const iteration = exec.scenario.iterationInTest;
  const quoteBody = cartQuoteBody(data.variantId, PLACE, syntheticPhone(iteration));
  const quote = post('/api/store/cart-quote', quoteBody, 'cart quote');
  if (!check(quote, { 'cart quote answers 200': (r) => r.status === 200 })) return void intakeUnexpected.add(1);
  const { quoteToken } = /** @type {{ quoteToken: string | null }} */ (quote.json());
  if (quoteToken === null) return void intakeUnexpected.add(1);
  const order = post('/api/store/orders', intakeBody(quoteToken, quoteBody, iteration), 'intake');
  intakeDuration.add(order.timings.duration);
  const outcome = intakeOutcomeOf(order.status, order.status === 201 ? order.json() : null);
  if (outcome === 'unexpected') return void intakeUnexpected.add(1);
  intakeOutcomes[outcome].add(1);
}

/** @param {Parameters<typeof summaryFiles>[2]} data */
export function handleSummary(data) {
  return summaryFiles('flash-sale', `k6 flash sale: ${target.host}, peak ${String(PEAK)}/s`, data, __ENV.SUMMARY_DIR);
}
