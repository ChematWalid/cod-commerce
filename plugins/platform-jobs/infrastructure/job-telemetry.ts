import { type DurableJobData, isLastAttempt, type JobAttempt, type QueueName } from '@cod/shared';
import { context, type Link, metrics, propagation, ROOT_CONTEXT, SpanStatusCode, trace } from '@opentelemetry/api';
import { JOB_DURATION_BUCKETS_SECONDS, JOB_METRICS, JOB_RESULTS, JOBS_METER_NAME } from '../domain/constants';
import { quietly } from '../domain/quietly';

const MS_PER_SECOND = 1000;

/** What travels with a job besides its data: the adder's trace and when it asked (issue 628). */
interface JobEnvelope {
  readonly traceparent?: string;
  readonly queuedAt: number;
}

type EnvelopedData = DurableJobData & { readonly _trace?: JobEnvelope };

/** `data` with the adder's trace context and the time it was added. */
export function enveloped<Data extends DurableJobData>(data: Data): Data {
  const carrier: Record<string, string> = {};
  quietly(() => {
    propagation.inject(context.active(), carrier);
  });
  const { traceparent } = carrier;
  const envelope: JobEnvelope = { queuedAt: Date.now(), ...(traceparent === undefined ? {} : { traceparent }) };
  return { ...data, _trace: envelope };
}

/** The job's own data, as its adder wrote it, and the envelope it travelled in. */
function opened(data: DurableJobData): { own: DurableJobData; envelope: JobEnvelope | undefined } {
  const { _trace: envelope, ...own } = data as EnvelopedData;
  return { own, envelope };
}

function linksTo(envelope: JobEnvelope | undefined): Link[] {
  if (envelope?.traceparent === undefined) return [];
  const carrier = { traceparent: envelope.traceparent };
  const adder = trace.getSpanContext(propagation.extract(ROOT_CONTEXT, carrier));
  return adder === undefined ? [] : [{ context: adder }];
}

/**
 * The run metrics and the `job.run` span of every platform queue (ADR 0015, issues 556 and 628). The span starts a
 * new trace that links to the adder's, since a job may run long after its request. Labels are queue names only.
 */
export class JobTelemetry {
  private readonly meter = metrics.getMeter(JOBS_METER_NAME);
  private readonly runs = this.meter.createCounter(JOB_METRICS.runs, { description: 'Job runs by queue and result' });
  private readonly duration = this.histogram(JOB_METRICS.duration, 'How long a job run takes');
  private readonly wait = this.histogram(JOB_METRICS.wait, 'How long a job waited for its first run, past its delay');

  /** Starts the queue's result series at 0, so an alert sees the first failure. */
  seed(queue: QueueName): void {
    quietly(() => {
      for (const result of JOB_RESULTS) this.runs.add(0, { queue, result });
    });
  }

  /** Runs `process` on the job's own data inside its span, and records how it ended. */
  run(
    queue: QueueName,
    data: DurableJobData,
    job: JobAttempt,
    process: (own: DurableJobData, job: JobAttempt) => Promise<void>,
  ): Promise<void> {
    const { own, envelope } = opened(data);
    const startedAt = Date.now();
    if (envelope !== undefined && job.attempts === 1) this.recordWait(queue, startedAt, envelope, own);
    const options = { links: linksTo(envelope), attributes: { queue, attempt: job.attempts } };
    const tracer = trace.getTracer(JOBS_METER_NAME);
    return tracer.startActiveSpan('job.run', options, ROOT_CONTEXT, async (span) => {
      try {
        await process(own, job);
        this.recordEnd(queue, 'ok', startedAt);
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        this.recordEnd(queue, isLastAttempt(job) ? 'exhausted' : 'retry', startedAt);
        throw error;
      } finally {
        span.end();
      }
    });
  }

  private recordWait(queue: QueueName, now: number, envelope: JobEnvelope, data: DurableJobData): void {
    const waited = now - envelope.queuedAt - (data.delayMs ?? 0);
    quietly(() => {
      this.wait.record(Math.max(0, waited) / MS_PER_SECOND, { queue });
    });
  }

  private recordEnd(queue: QueueName, result: (typeof JOB_RESULTS)[number], startedAt: number): void {
    quietly(() => {
      this.runs.add(1, { queue, result });
      this.duration.record((Date.now() - startedAt) / MS_PER_SECOND, { queue });
    });
  }

  private histogram(name: string, description: string) {
    return this.meter.createHistogram(name, {
      description,
      unit: 's',
      advice: { explicitBucketBoundaries: [...JOB_DURATION_BUCKETS_SECONDS] },
    });
  }
}
