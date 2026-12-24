import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { LabelExpiryService } from '../../application/label-expiry.service';
import { PrintLabelsService } from '../../application/print-labels.service';
import { RunLabelJobService } from '../../application/run-label-job.service';
import { ActionReachAdapter } from '../action-reach.adapter';
import { trackingSignals } from '../tracking.signals';
import { CarrierLabelsAdapter } from './carrier-labels.adapter';
import { FinishedLabelJobsAdapter } from './finished-label-jobs.adapter';
import { LabelFilesAdapter } from './label-files.adapter';
import { DocumentsLabelJobQueue } from './label-job.queue';
import { LabelJobReconcileSource } from './label-job.reconcile-source';
import { LabelJobRegistration } from './label-job.registration';
import { LabelJobRepository } from './label-job.repository';
import { LabelJobScan } from './label-job.scan';
import { LabelReadsAdapter } from './label-reads.adapter';
import { LabelRequestersAdapter } from './label-requesters.adapter';
import { PdfLabelRenderer } from './pdf-label-renderer';

type Shared = [ActionReachAdapter, LabelReadsAdapter, LabelRequestersAdapter, LabelJobRepository, LabelFilesAdapter];
const SHARED = [ActionReachAdapter, LabelReadsAdapter, LabelRequestersAdapter, LabelJobRepository, LabelFilesAdapter];
const portsOf = ([reach, labels, requesters, jobs, files]: Shared) => ({
  ...{ reach, labels, requesters, jobs, files },
  signals: trackingSignals,
});

/** Printing parcel labels, ours and the carriers': the request side, the poll, the worker's job and our files' expiry. */
export const LABEL_PROVIDERS: Provider[] = [
  LabelReadsAdapter,
  LabelFilesAdapter,
  LabelRequestersAdapter,
  LabelJobRepository,
  LabelJobScan,
  DocumentsLabelJobQueue,
  LabelJobReconcileSource,
  PdfLabelRenderer,
  CarrierLabelsAdapter,
  {
    provide: PrintLabelsService,
    useFactory: (queue: DocumentsLabelJobQueue, ...shared: Shared) =>
      new PrintLabelsService<RequestContext>({ ...portsOf(shared), queue }),
    inject: [DocumentsLabelJobQueue, ...SHARED],
  },
  {
    provide: RunLabelJobService,
    useFactory: (renderer: PdfLabelRenderer, carrierLabels: CarrierLabelsAdapter, ...shared: Shared) =>
      new RunLabelJobService<RequestContext>({
        ...portsOf(shared),
        carrierLabels,
        renderer: { render: (pages) => trackingSignals.rendering(() => renderer.render(pages)) },
      }),
    inject: [PdfLabelRenderer, CarrierLabelsAdapter, ...SHARED],
  },
  LabelJobRegistration,
  FinishedLabelJobsAdapter,
  {
    provide: LabelExpiryService,
    useFactory: (jobs: FinishedLabelJobsAdapter) => new LabelExpiryService(jobs, trackingSignals),
    inject: [FinishedLabelJobsAdapter],
  },
];
