import type { ImportSignalsPort, JobReport, SignalledJob } from '../../application/ports/job-signals.port';

export class RecordingSignals implements ImportSignalsPort {
  readonly ends: { jobId: string; report: JobReport }[] = [];
  readonly drops: string[] = [];

  ended(job: SignalledJob, report: JobReport): void {
    this.ends.push({ jobId: job.jobId, report });
  }

  dropped(_job: SignalledJob, reason: string): void {
    this.drops.push(reason);
  }

  run<T>(_kind: string, work: () => Promise<T>): Promise<T> {
    return work();
  }
}
