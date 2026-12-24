// The report of scripts/evidence/P5.S1-otel.sh.
//   node P5.S1-otel-report.mjs <collector-log> <prometheus-url> <out-dir> <image-commit>
// Writes metrics.txt and spans.txt (the debug exporter's own words) and README.md with the checks. A missing metric, a
// label that looks like an id, a name or a host, or an empty panel is written as a FINDING, not thrown: the run is evidence.
/* global process, console, fetch, URLSearchParams */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [logFile, prometheus, outDir, commit] = process.argv.slice(2);
const log = readFileSync(logFile, 'utf8');

const METRICS = [
  'dispatch_attempts_total',
  'dispatch_preflight_failures_total',
  'carrier_accounts_changed_total',
  'dispatch_duration_seconds',
  'dispatch_oldest_dispatching_seconds',
  'carrier_call_duration_seconds',
  'order_db_conflict_total',
];
const SPANS = ['carriers.dispatch.batch', 'carriers.dispatch.parcel', 'carriers.adapter.call'];
const HISTOGRAMS = new Set(['dispatch_duration_seconds', 'carrier_call_duration_seconds']);
/** An id (a long run of digits), an account or buyer name, a URL, an address or a host name. */
const UNSAFE_VALUE = /\d{6,}|courier |buyer|:\/\/|\d+\.\d+\.\d+\.\d+|localhost/i;
const BUYER_VALUES = /Signal Buyer|Signals courier|\+?213\d{9}|Didouche/;
const findings = [];

/** The last block the debug exporter printed for a metric: its descriptor and data points. */
function metricBlock(name) {
  const blocks = log.split(/^Metric #\d+$/m).filter((block) => block.includes(`-> Name: ${name}\n`));
  return blocks
    .at(-1)
    ?.split(/^(?:ScopeMetrics|ResourceMetrics|InstrumentationScope)\b/m)[0]
    .trim();
}

/** Every span the collector printed, with its attributes and the text of its block. */
const spans = log
  .split(/^Span #\d+$/m)
  .slice(1)
  .map((chunk) => {
    const text = chunk.split(/^(?:ResourceSpans|ScopeSpans|ResourceMetrics|ResourceLog)\b|^\d{4}-\d\d-\d\dT/m)[0];
    const field = (label) => new RegExp(`^\\s*${label}\\s*:[ \\t]*(\\S*)`, 'm').exec(text)?.[1] ?? '';
    return { trace: field('Trace ID'), parent: field('Parent ID'), id: field('ID'), name: field('Name'), text };
  });
const byId = new Map(spans.map((span) => [span.id, span]));

async function api(path, params) {
  const response = await fetch(`${prometheus}${path}?${new URLSearchParams(params)}`);
  const body = await response.json();
  if (body.status !== 'success') return { error: body.error };
  return body.data;
}

const metricLines = [];
for (const name of METRICS) {
  const block = metricBlock(name);
  if (block === undefined) findings.push(`the collector received no ${name}`);
  else metricLines.push(block, '');
}
writeFileSync(join(outDir, 'metrics.txt'), `${metricLines.join('\n')}\n`);

const labelLines = [];
for (const name of METRICS) {
  const match = HISTOGRAMS.has(name) ? `${name}_count` : name;
  const series = await api('/api/v1/series', { 'match[]': match });
  if (series.length === 0) labelLines.push(`| \`${name}\` | not in Prometheus | |`);
  for (const labels of series) {
    const own = Object.entries(labels).filter(([key]) => !['__name__', 'job', 'instance'].includes(key));
    for (const [key, value] of own) {
      if (UNSAFE_VALUE.test(value)) findings.push(`${name}: label ${key}="${value}" may hold an id, name or host`);
    }
    const shown = own.map(([key, value]) => `${key}="${value}"`).join(', ') || '(none)';
    labelLines.push(
      `| \`${labels.__name__}\` | ${shown} | job=${labels.job}, instance=${labels.instance ?? '(none)'} |`,
    );
  }
}

const spanLines = [];
const parentLines = [];
for (const name of SPANS) {
  const found = spans.filter((span) => span.name === name);
  if (found.length === 0) findings.push(`the collector received no span ${name}`);
  // One successful example and the last one of each name: the whole log repeats them.
  for (const span of [...new Set([found[0], found.at(-1)])].filter(Boolean)) {
    if (BUYER_VALUES.test(span.text)) findings.push(`${name}: a buyer or account value is in its attributes`);
    const parent = byId.get(span.parent);
    parentLines.push(
      `| ${name} | \`${span.trace}\` | \`${span.id}\` | ${parent ? `${parent.name} \`${span.parent}\`` : span.parent ? `\`${span.parent}\` (not in the log)` : 'none (root)'} |`,
    );
    spanLines.push(`Span${span.text.trimEnd()}`, '');
  }
  for (const span of found) {
    if (BUYER_VALUES.test(span.text)) findings.push(`${name}: a buyer or account value is in its attributes`);
  }
}
writeFileSync(join(outDir, 'spans.txt'), `${spanLines.join('\n')}\n`);

const names = new Set(await api('/api/v1/label/__name__/values', {}));
const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
async function query(title, expression) {
  const expr = expression.replaceAll('$__rate_interval', '5m');
  for (const [name] of expr.matchAll(/\b(?:dispatch|carrier|order_db)_[a-z_]+/g)) {
    if (!['carrier_system'].includes(name) && !names.has(name)) findings.push(`${title}: no series is named ${name}`);
  }
  const data = await api('/api/v1/query', { query: expr });
  const rows = data.result ?? [];
  const shown = rows
    .map(({ metric, value }) => `${Object.values(metric).join(' ') || '·'} = ${Number(value[1]).toPrecision(3)}`)
    .join('; ');
  const usable = rows.some(({ value }) => !Number.isNaN(Number(value[1])));
  const why = data.error ?? (rows.length === 0 ? 'empty: no matching series or too few samples' : 'empty: NaN');
  return `| ${cell(title)} | \`${cell(expr)}\` | ${usable ? cell(shown) : cell(why)} |`;
}

const dashboard = JSON.parse(readFileSync('ops/grafana/dashboards/delivery.json', 'utf8'));
const panelLines = [];
for (const panel of dashboard.panels) {
  for (const target of panel.targets) panelLines.push(await query(panel.title, target.expr));
}
const rules = readFileSync('ops/alerts/rules.yml', 'utf8');
const ruleLines = [];
for (const [, alert, expr] of rules.matchAll(/- alert: (Dispatch\w+)\n\s+expr:([\s\S]*?)\n\s+for:/g)) {
  // The threshold is what decides firing; the names are what this checks, so the expression runs as written.
  ruleLines.push(
    await query(
      alert,
      expr
        .replace(/^\s*\|/, '')
        .trim()
        .replaceAll(/\s+/g, ' '),
    ),
  );
}

const table = (head, rows) => [head, head.replaceAll(/[^|]+/g, ' --- '), ...rows].join('\n');
const readme = `# P5.S1 observability evidence

Produced by \`scripts/evidence/P5.S1-otel.sh\` from the built api and worker of image-relevant commit \`${commit}\`, exporting
OTLP to the pinned collector, which forwards metrics to the pinned Prometheus (OTLP receiver). Synthetic data; no carrier
was called (Private Courier has no network). The collector ran without its tail sampler, so every span was printed; the
scrub processor stayed on. **The Grafana dashboard import was not tested: there is no Grafana image on this machine.**

\`order_db_conflict_total\` counts only a real Postgres lock conflict, which this run does not force: its series are there at
zero (checkout flow only) and no conflict was produced.

## Findings

${[...new Set(findings)].map((line) => `- FINDING: ${line}`).join('\n') || 'None.'}

## Series and labels in Prometheus

${table('| Series | Own labels | Resource labels |', [...new Set(labelLines)])}

Raw data points as the collector printed them: [\`metrics.txt\`](metrics.txt).

## Spans

${table('| Span | Trace | Id | Parent |', parentLines)}

The three carriers spans carry no attributes of their own. A parcel span's parent is the job queue's span, in a trace apart
from the request that made the batch.

The spans as printed: [\`spans.txt\`](spans.txt).

## Every panel of ops/grafana/dashboards/delivery.json

\`$__rate_interval\` is written as 5m.

${table('| Panel | Expression | Result |', panelLines)}

## The dispatch alerts of ops/alerts/rules.yml

An alert's expression answers only while its condition holds, so "empty" means "not firing" when its names exist.

${table('| Alert | Expression | Result |', ruleLines)}
`;
writeFileSync(join(outDir, 'README.md'), readme);
console.log(`${findings.length} finding(s); ${panelLines.length} panels, ${ruleLines.length} alerts queried`);
