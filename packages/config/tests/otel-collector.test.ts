import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const repoRoot = resolve(__dirname, '../../..');
const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');

interface Pipeline {
  readonly receivers: string[];
  readonly processors: string[];
  readonly exporters: string[];
}

interface CollectorConfig {
  readonly processors: Record<string, Record<string, unknown>>;
  readonly service: { readonly pipelines: Record<string, Pipeline> };
}

interface ComposeService {
  readonly image?: string;
  readonly profiles?: string[];
  readonly mem_limit?: string;
}

interface ComposeFile {
  readonly services: Record<string, ComposeService>;
  readonly configs: Record<string, { readonly content?: string }>;
}

const collectorSource = read('otel/collector.yaml');
const collector = parse(collectorSource) as CollectorConfig;
const compose = parse(read('docker-compose.yml'), { merge: true }) as ComposeFile;
const pipelines = Object.entries(collector.service.pipelines);

describe('otel/collector.yaml (ADR 0015)', () => {
  it.each(pipelines)('limits memory first and batches last in the %s pipeline', (_name, pipeline) => {
    // Assert
    expect(pipeline.processors[0]).toBe('memory_limiter');
    expect(pipeline.processors.at(-1)).toBe('batch');
    expect(pipeline.processors).toContain('transform/scrub');
  });

  it("deletes the query string (a shopper's search text is in the name of a fetch span too), headers, client addresses and SQL literals of spans before export", () => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as { trace_statements: { statements: string[] }[] };
    const statements = scrub.trace_statements.flatMap((group) => group.statements);
    const has = (fragment: string): boolean => statements.some((statement) => statement.includes(fragment));

    // Assert
    expect(has('delete_key(span.attributes, "url.query")')).toBe(true);
    expect(has('replace_pattern(span.attributes["url.full"]')).toBe(true);
    expect(statements).toContain(String.raw`replace_pattern(span.name, "\\?.*$", "")`);
    expect(has('header')).toBe(true);
    expect(has('client\\\\.address')).toBe(true);
    expect(has('replace_pattern(span.attributes["db.statement"]')).toBe(true);
  });

  it('keeps only the command name of Redis and Valkey statements, under both semantic conventions', () => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as { trace_statements: { statements: string[] }[] };
    const statements = scrub.trace_statements.flatMap((group) => group.statements);
    const keepCommandName = String.raw`"(?s)^(\\S+).*$", "$$1")`;
    const redisRule = (attribute: string): string | undefined =>
      statements.find((s) => s.startsWith(`replace_pattern(span.attributes["${attribute}"], ${keepCommandName}`));

    // Assert
    for (const attribute of ['db.statement', 'db.query.text']) {
      expect(redisRule(attribute)).toContain('IsMatch(span.attributes["db.system"], "^(redis|valkey)$")');
      expect(redisRule(attribute)).toContain('IsMatch(span.attributes["db.system.name"], "^(redis|valkey)$")');
    }
  });

  it('redacts the session token of cache keys on spans and on their cache.hit / cache.miss events (#366)', () => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as {
      trace_statements: { context: string; statements: string[] }[];
    };
    const spanStatements = scrub.trace_statements.filter((g) => g.context === 'span').flatMap((g) => g.statements);
    const eventStatements = scrub.trace_statements
      .filter((g) => g.context === 'spanevent')
      .flatMap((g) => g.statements);
    const lastSegment = String.raw`"[^:]+$", "?")`;

    // Assert
    expect(spanStatements).toContain(`replace_pattern(span.attributes["cache.key"], ${lastSegment}`);
    expect(eventStatements).toContain(
      String.raw`replace_pattern(spanevent.attributes["key"], ${lastSegment} where IsMatch(spanevent.name, "^cache\\.")`,
    );
  });

  it('replaces a token path segment in the span name and every URL attribute (#366)', () => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as { trace_statements: { statements: string[] }[] };
    const statements = scrub.trace_statements.flatMap((group) => group.statements);
    const tokenPath = String.raw`"/(verify-email|reset-password|accept-invitation|confirm-email-change)/[^/?#]+", "/$$1/:token")`;
    const targets = [
      'span.name',
      ...['url.full', 'http.url', 'http.target', 'url.path', 'http.route'].map(
        (attribute) => `span.attributes["${attribute}"]`,
      ),
    ];

    // Assert
    for (const target of targets) expect(statements).toContain(`replace_pattern(${target}, ${tokenPath}`);
    // Nor the account key of a webhook URL (#557).
    const accountKey = String.raw`"(/webhooks/[^/?#]+/)[^/?#]+", "$$1:accountKey")`;
    for (const target of targets) expect(statements).toContain(`replace_pattern(${target}, ${accountKey}`);
  });

  it('redacts phone numbers, e-mail and IP addresses in log messages', () => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as { log_statements: { statements: string[] }[] };
    const statements = scrub.log_statements.flatMap((group) => group.statements);
    const redactions = statements.filter((s) => s.startsWith('replace_pattern(log.body, '));

    // Assert
    for (const marker of ['"<phone>")', '"<email>")', '"<ip>")']) {
      expect(redactions.some((s) => s.endsWith(marker))).toBe(true);
    }
    // A token in a logged path (#366).
    expect(redactions.some((s) => s.includes('/(verify-email|') && s.endsWith('"/$$1/:token")'))).toBe(true);
  });

  it.each([
    ['spanevent', 'spanevent.attributes["exception.message"]'],
    ['spanevent', 'spanevent.attributes["exception.stacktrace"]'],
    ['span', 'span.status.message'],
  ])('redacts a phone, e-mail and IP address in %s target %s (S12)', (context, target) => {
    // Arrange
    const scrub = collector.processors['transform/scrub'] as {
      trace_statements: { context: string; statements: string[] }[];
    };
    const rules = scrub.trace_statements
      .filter((group) => group.context === context)
      .flatMap((group) => group.statements)
      .filter((statement) => statement.startsWith(`replace_pattern(${target}, `))
      .map((statement) => /^replace_pattern\(.+?, "(.*)", "(<\w+>)"\)$/.exec(statement))
      .map((match) => ({
        pattern: new RegExp((match?.[1] ?? '').replaceAll('\\\\', '\\'), 'g'),
        mark: match?.[2] ?? '',
      }));
    const message = 'invalid 0555 12 34 56 / +213 555 12 34 56 for a@example.com from 203.0.113.7';

    // Act
    const scrubbed = rules.reduce((text, { pattern, mark }) => text.replace(pattern, mark), message);

    // Assert
    expect(rules).toHaveLength(4);
    expect(scrubbed).toBe('invalid <phone> / <phone> for <email> from <ip>');
  });

  it('keeps errors and slow traces, samples 10 % of the rest and never keeps a visitor beacon', () => {
    // Arrange
    const policies = (collector.processors['tail_sampling'] as { policies: { type: string }[] }).policies;
    const sampling = JSON.stringify(policies);

    // Assert
    expect(collector.service.pipelines['traces']?.processors).toContain('tail_sampling');
    expect(policies[0]?.type).toBe('drop');
    expect(sampling).toContain('/api/store/visitors/(track|beacon)');
    expect(sampling).toContain('"status_codes":["ERROR"]');
    expect(sampling).toContain('"threshold_ms":1000');
    expect(sampling).toContain('"sampling_percentage":10');
  });

  it('exports only to the debug exporter: Grafana Cloud comes from the deployed overlay', () => {
    // Assert
    for (const [, pipeline] of pipelines) expect(pipeline.exporters).toEqual(['debug']);
    expect(read('otel/collector.grafana.yaml')).toContain('${env:GRAFANA_OTLP_AUTH}');
  });
});

describe('the compose collector', () => {
  it('runs a copy of otel/collector.yaml, with compose escaping only', () => {
    // Act
    const inline = compose.configs['otel_collector_yaml']?.content?.replaceAll('$$', '$');

    // Assert
    expect(inline?.trim()).toBe(collectorSource.trim());
  });

  it('uses the collector image tool.sh pins, in the ops profile, under its 150 MB limit', () => {
    // Arrange
    const pinned = spawnSync('bash', [join(repoRoot, 'scripts/ops/tool.sh'), 'image', 'otelcol'], {
      encoding: 'utf8',
    }).stdout.trim();
    const service = compose.services['otel-collector'];

    // Assert
    expect(service?.image).toBe(pinned);
    expect(service?.profiles).toEqual(['ops']);
    expect(service?.mem_limit).toBe('150m');
  });
});
