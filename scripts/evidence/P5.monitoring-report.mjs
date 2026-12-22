// The report of scripts/evidence/P5.monitoring.sh.
//   node P5.monitoring-report.mjs <collector-log> <prometheus-url> <out-dir> <image-commit>
// Writes README.md: the labels of the new series, the job.run spans and their links, and every query of
// ops/grafana/dashboards/queues.json and of the new alerts as Prometheus answers it.
/* global process, console, fetch, URLSearchParams */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [logFile, prometheus, outDir, commit] = process.argv.slice(2);
const METRICS =
  /^(jobs_runs|job_run_duration|job_wait|scheduler_task_(runs|duration)|breaker_state|business_semaphore|outbox_)/;

async function api(path, params = {}) {
  const response = await fetch(`${prometheus}${path}?${new URLSearchParams(params)}`);
  return (await response.json()).data;
}

const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ');
async function query(title, expr) {
  const data = await api('/api/v1/query', { query: expr });
  const rows = (data?.result ?? []).filter(({ value }) => !Number.isNaN(Number(value[1])));
  const shown = rows
    .slice(0, 4)
    .map(({ metric, value }) => `${Object.values(metric).join(' ') || '·'} = ${Number(value[1]).toPrecision(3)}`)
    .join('; ');
  return `| ${cell(title)} | \`${cell(expr)}\` | ${cell(shown) || 'empty'} |`;
}

const names = (await api('/api/v1/label/__name__/values')).filter((name) => METRICS.test(name));
const series = [];
for (const name of names) {
  const found = await api('/api/v1/series', { 'match[]': name });
  const labels = new Set(found.flatMap((s) => Object.keys(s)));
  series.push(`| \`${name}\` | ${[...labels].filter((l) => l !== '__name__').join(', ')} | ${found.length} |`);
}
const panels = [];
for (const panel of JSON.parse(readFileSync('ops/grafana/dashboards/queues.json', 'utf8')).panels) {
  for (const target of panel.targets) panels.push(await query(panel.title, target.expr));
}
const rules = [];
const added =
  /- alert: (JobFailure\w+|Breaker\w+|Semaphore\w+|SchedulerTask\w+|OutboxDeliveryLag\w+|OutboxConsumer\w+)\n\s+expr: \|([\s\S]*?)\n\s+for:/g;
for (const [, alert, expr] of readFileSync('ops/alerts/rules.yml', 'utf8').matchAll(added)) {
  rules.push(await query(alert, expr.trim().replaceAll(/\s+/g, ' ')));
}
const spans = readFileSync(logFile, 'utf8')
  .split(/^Span #\d+$/m)
  .filter((chunk) => /Name\s*:\s*job\.run/.test(chunk));
const linked = spans.filter((chunk) => /^Links:/m.test(chunk));
const sample =
  linked
    .at(-1)
    ?.split(/^(?:ResourceSpans|ScopeSpans)\b|^\d{4}-\d\d-\d\dT/m)[0]
    .trim() ?? 'none';

const table = (head, rows) => [head, head.replaceAll(/[^|]+/g, ' --- '), ...rows].join('\n');
writeFileSync(
  join(outDir, 'README.md'),
  `# P5 monitoring evidence

From \`scripts/evidence/P5.monitoring.sh\`, image-relevant commit \`${commit}\`. Synthetic data. The Grafana loading of every
dashboard is checked by scripts/ops/grafana-check.sh (screens in ../screens/). "empty" is a query with no series or samples; for an alert it means
not firing.

## New series

${table('| Series | Labels | Series count |', series)}

## job.run spans

${spans.length} printed, ${linked.length} with a link to the adder's span. One as printed:

\`\`\`
${sample}
\`\`\`

## Queues dashboard

${table('| Panel | Expression | Result |', panels)}

## New alerts

${table('| Alert | Expression | Result |', rules)}
`,
);
console.log(`${names.length} series names, ${linked.length}/${spans.length} job.run spans linked`);
