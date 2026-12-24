import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { EXTERNAL_METRICS, metricNamesIn, type OtlpMetric, prometheusNameOf, prometheusSeriesOf } from './ops-metrics';

const ROOT = resolve(__dirname, '../../..');
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

interface AlertRule {
  readonly alert: string;
  readonly expr: string;
  readonly for?: string;
  readonly labels?: Record<string, string>;
  readonly annotations?: Record<string, string>;
}
interface RuleFile {
  readonly groups: { readonly name: string; readonly rules: AlertRule[] }[];
}
interface Target {
  readonly expr: string;
  readonly datasource?: { readonly uid?: string };
}
interface Panel {
  readonly title: string;
  readonly type: string;
  readonly targets?: Target[];
  readonly datasource?: { readonly uid?: string };
}
interface Dashboard {
  readonly uid: string;
  readonly title: string;
  readonly __inputs: { readonly name: string; readonly pluginId: string }[];
  readonly panels: Panel[];
}
interface CollectorConfig {
  readonly receivers: Record<string, { readonly metrics?: Record<string, { readonly enabled?: boolean }> }>;
  readonly service: { readonly pipelines: Record<string, { readonly receivers: string[] }> };
}

const DASHBOARD_DIR = 'ops/grafana/dashboards';
const DASHBOARD_FILES = [
  'is-buying-working.json',
  'queues.json',
  'data-tier.json',
  'order-ops.json',
  'platform.json',
  'delivery.json',
  'storefront.json',
  'auth.json',
  'catalog.json',
] as const;
const rules = (parse(read('ops/alerts/rules.yml')) as RuleFile).groups.flatMap((group) => group.rules);
const dashboards = DASHBOARD_FILES.map((file) => JSON.parse(read(`${DASHBOARD_DIR}/${file}`)) as Dashboard);
const collector = parse(read('otel/collector.yaml')) as CollectorConfig;
const metricsDump = read('docs/evidence/P3.S5a/otel/metrics-dump.md');
const PLATFORM_METRICS = 'plugins/platform-metrics';
/** Gauges created after the P3.S5a dump was recorded; the dump is evidence and is not rewritten. */
const ADDED_AFTER_DUMP = new Set(
  'intake_spool_dead_letter_length dispatch_oldest_dispatching_seconds parcel_action_oldest_open_seconds outbox_parked outbox_failed inbound_webhook_backlog webhooks_kill_switch_state'.split(
    ' ',
  ),
);

/**
 * The gauges `plugins/platform-metrics` creates: each `METRIC_NAMES` entry and the unit its exporter declares for it.
 * Read from the sources, since only the plugin's entry point may be imported and it loads Vendure.
 */
function platformGauges(): OtlpMetric[] {
  const names = new Map(
    [...read(`${PLATFORM_METRICS}/domain/constants.ts`).matchAll(/^\s+(\w+): '([a-z_]+)',$/gm)].map(
      ([, key, name]) => [key, name] as const,
    ),
  );
  const specs = read(`${PLATFORM_METRICS}/infrastructure/otel-gauge-exporter.ts`).matchAll(
    /\[METRIC_NAMES\.(\w+)\]: \{ description: '[^']*', unit: '([^']+)' \}/g,
  );
  return [...specs].map(([, key, unit]) => ({
    name: names.get(key ?? '') ?? `unknown:${key ?? ''}`,
    unit: unit ?? '',
    kind: 'gauge',
  }));
}

const EMITTED = new Set([...platformGauges(), ...EXTERNAL_METRICS].flatMap(prometheusSeriesOf));
const expressions: { readonly where: string; readonly expr: string }[] = [
  ...rules.map((rule) => ({ where: `alert ${rule.alert}`, expr: rule.expr })),
  ...dashboards.flatMap((dashboard) =>
    dashboard.panels.flatMap((panel) =>
      (panel.targets ?? []).map((target) => ({ where: `${dashboard.uid} / ${panel.title}`, expr: target.expr })),
    ),
  ),
];

describe('the platform gauges read from plugins/platform-metrics', () => {
  it('finds a unit for every gauge name, and they match the live collector dump', () => {
    // Arrange
    const gauges = platformGauges();

    // Assert
    expect(gauges.length).toBe(14);
    for (const gauge of gauges.filter(({ name }) => !ADDED_AFTER_DUMP.has(name))) {
      expect(metricsDump, gauge.name).toContain(`-> Name: ${gauge.name}\n-> Unit: ${gauge.unit}\n`);
    }
  });
});

describe('OTLP → Prometheus metric names', () => {
  it.each([
    [{ name: 'outbox_pending', unit: '{event}', kind: 'gauge' }, 'outbox_pending'],
    [{ name: 'outbox_oldest_age_seconds', unit: 's', kind: 'gauge' }, 'outbox_oldest_age_seconds'],
    [{ name: 'redis.memory.used', unit: 'By', kind: 'gauge' }, 'redis_memory_used_bytes'],
    [{ name: 'redis.keyspace.hits', unit: '{hit}', kind: 'counter' }, 'redis_keyspace_hits_total'],
    [{ name: 'postgresql.commits', unit: '1', kind: 'counter' }, 'postgresql_commits_total'],
    [{ name: 'postgresql.backends', unit: '1', kind: 'updown' }, 'postgresql_backends'],
    [{ name: 'nodejs.eventloop.utilization', unit: '1', kind: 'gauge' }, 'nodejs_eventloop_utilization_ratio'],
  ] as const)('names %o as %s', (metric, expected) => {
    // Act / Assert
    expect(prometheusNameOf(metric)).toBe(expected);
  });

  it('gives a histogram its bucket, count and sum series', () => {
    // Act
    const series = prometheusSeriesOf({ name: 'http.server.request.duration', unit: 's', kind: 'histogram' });

    // Assert
    expect(series).toEqual([
      'http_server_request_duration_seconds_bucket',
      'http_server_request_duration_seconds_count',
      'http_server_request_duration_seconds_sum',
    ]);
  });
});

describe('metricNamesIn', () => {
  it('finds the selectors and skips functions, labels, ranges, groupings and variables', () => {
    // Arrange
    const expression =
      'histogram_quantile(0.95, sum by (le, job) (rate(a_bucket{job="cod/cod-api", x=~"5.."}[$__rate_interval])))' +
      ' / on (job) group_left b offset 5m > bool 1e3 and absent_over_time(c[10m])';

    // Act / Assert
    expect(metricNamesIn(expression).sort()).toEqual(['a_bucket', 'b', 'c']);
  });
});

describe('ops/alerts/rules.yml (ADR 0015, system-design §8)', () => {
  it.each(
    'ApiServerErrorRate ReadyzDown OutboxLag WebhookBacklog ValkeyMemoryHigh ValkeyMemoryCritical QueueOldestWaitingCritical QueueOldestWaitingBulk WorkerAbsent OrderExportFailures OrderListSlow DispatchFailureRatioHigh DispatchStuck ParcelActionStuck ParcelEventFailures UndispatchFailing LateParcelScanStalled ReturnProcessingFailing ExchangeReturnConflict'.split(
      ' ',
    ),
  )('has the %s alert', (name) => {
    // Assert
    expect(rules.map((rule) => rule.alert)).toContain(name);
  });

  it.each(rules.map((rule) => [rule.alert, rule] as const))('gives %s a level and a summary', (_name, rule) => {
    // Assert
    expect(['page', 'notify']).toContain(rule.labels?.['severity']);
    expect(rule.annotations?.['summary']).toBeTruthy();
  });

  it('pages for Valkey above 80 % and only notifies at 60 % (cache writes off)', () => {
    // Arrange
    const byName = new Map(rules.map((rule) => [rule.alert, rule]));

    // Assert
    expect(byName.get('ValkeyMemoryHigh')?.expr).toMatch(/>\s*0\.6\b/);
    expect(byName.get('ValkeyMemoryHigh')?.labels?.['severity']).toBe('notify');
    expect(byName.get('ValkeyMemoryCritical')?.expr).toMatch(/>\s*0\.8\b/);
    expect(byName.get('ValkeyMemoryCritical')?.labels?.['severity']).toBe('page');
  });

  it('calls the worker absent after 10 minutes without its gauges', () => {
    // Arrange
    const worker = rules.find((rule) => rule.alert === 'WorkerAbsent');

    // Assert
    expect(worker?.expr).toContain('absent_over_time(');
    expect(worker?.expr).toContain('[10m]');
  });
});

describe('ops/grafana/dashboards', () => {
  it('holds exactly the dashboards of ADR 0015, order-ops (issue 507) and platform', () => {
    // Assert
    expect(readdirSync(join(ROOT, DASHBOARD_DIR)).sort()).toEqual([...DASHBOARD_FILES].sort());
  });

  it.each(dashboards.map((dashboard) => [dashboard.uid, dashboard] as const))(
    'imports %s with a chosen Prometheus data source and queries in every panel',
    (_uid, dashboard) => {
      // Assert
      expect(dashboard.__inputs).toEqual([expect.objectContaining({ name: 'DS_PROMETHEUS', pluginId: 'prometheus' })]);
      expect(dashboard.panels.length).toBeGreaterThan(0);
      for (const panel of dashboard.panels) {
        expect(panel.datasource?.uid, panel.title).toBe('${DS_PROMETHEUS}');
        expect(panel.targets?.length, panel.title).toBeGreaterThan(0);
      }
    },
  );

  it('gives every dashboard its own uid', () => {
    // Assert
    expect(new Set(dashboards.map((dashboard) => dashboard.uid)).size).toBe(dashboards.length);
  });
});

describe('every metric a dashboard or an alert reads is emitted', () => {
  it.each(expressions.map((entry) => [entry.where, entry.expr] as const))('%s', (_where, expr) => {
    // Act
    const missing = metricNamesIn(expr).filter((name) => !EMITTED.has(name));

    // Assert
    expect(metricNamesIn(expr).length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('reads redis and postgresql metrics the live collector run printed, or ones its config switches on', () => {
    // Arrange
    const receiverMetrics = EXTERNAL_METRICS.filter((m) => m.source === 'redis' || m.source === 'postgresql');
    const switchedOn = (name: string): boolean =>
      Object.values(collector.receivers).some((receiver) => receiver.metrics?.[name]?.enabled === true);

    // Assert
    for (const metric of receiverMetrics) {
      expect(metricsDump.includes(`Name: ${metric.name}\n`) || switchedOn(metric.name), metric.name).toBe(true);
    }
  });

  it('names only order-intake counters the plugin really creates', () => {
    // Arrange
    const constants =
      read('plugins/order-intake/domain/visitor-constants.ts') + read('plugins/order-intake/domain/constants.ts');

    // Assert
    for (const metric of EXTERNAL_METRICS.filter((m) => m.source === 'order-intake')) {
      expect(constants, metric.name).toContain(`'${metric.name}'`);
    }
  });

  it('names only order-ops metrics the plugin really creates', () => {
    // Arrange
    const constants =
      read('plugins/order-ops/domain/signals/constants.ts') + read('plugins/order-ops/domain/constants.ts');

    // Assert
    for (const metric of EXTERNAL_METRICS.filter((m) => m.source === 'order-ops')) {
      expect(constants, metric.name).toContain(`'${metric.name}'`);
    }
  });

  it.each([
    ['order-db-conflict', 'packages/shared/src/orders/lock-conflict.ts'],
    ['spam', 'plugins/spam/domain/constants.ts'],
    ['distribution', 'plugins/distribution/domain/constants.ts'],
    ['customers', 'plugins/customers/domain/constants.ts'],
    ['platform-webhooks', 'plugins/platform-webhooks/domain/constants.ts'],
    ['platform-outbox', 'plugins/platform-outbox/domain/constants.ts'],
    ['platform-jobs', 'plugins/platform-jobs/domain/constants.ts'],
    ['rate-limit', 'plugins/rate-limit/domain/constants.ts'],
    ['tenancy', 'plugins/tenancy/domain/constants.ts'],
    ['rbac', 'plugins/rbac/domain/constants.ts'],
    ['auth', 'plugins/auth/domain/constants.ts'],
    ['delivery-pricing', 'plugins/delivery-pricing/domain/constants.ts'],
    ['carriers', 'plugins/carriers/domain/constants.ts'],
    ['carriers-adapter-kit', 'plugins/carriers/domain/adapter-kit.ts'],
    ['tracking', 'plugins/tracking/domain/constants.ts'],
    ['quote-token', 'packages/shared/src/pricing/reasons.ts'],
    ['offers', 'plugins/offers/domain/constants.ts'],
    ['delivery-pricing', 'plugins/delivery-pricing/domain/constants.ts'],
    ['catalog-import', 'plugins/catalog-import/domain/constants.ts'],
    ['catalog-packs', 'plugins/catalog-packs/domain/constants.ts'],
    ['collections-rules', 'plugins/collections-rules/domain/constants.ts'],
    ['returns', 'plugins/returns/domain/constants.ts'],
  ] as const)('names only %s metrics the plugin really creates', (source, file) => {
    // Arrange
    const constants = read(file);
    const named = EXTERNAL_METRICS.filter((m) => m.source === source);
    // Assert
    expect(named.length).toBeGreaterThan(0);
    for (const metric of named) {
      expect(constants, metric.name).toContain(`'${metric.name}'`);
    }
  });

  it('runs the receivers those metrics come from in the metrics pipeline', () => {
    // Arrange
    const receivers = collector.service.pipelines['metrics']?.receivers ?? [];
    const sources = new Set(EXTERNAL_METRICS.map((metric) => metric.source));

    // Assert
    for (const receiver of ['redis', 'postgresql', 'httpcheck'] as const) {
      expect(sources.has(receiver)).toBe(true);
      expect(
        receivers.some((name) => name === receiver || name.startsWith(`${receiver}/`)),
        receiver,
      ).toBe(true);
    }
  });
});
