import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { PrintLabelsService } from '../../application/print-labels.service';
import { ActionReachAdapter } from '../action-reach.adapter';
import { LabelFilesAdapter } from './label-files.adapter';
import { LabelReadsAdapter } from './label-reads.adapter';
import { PdfLabelRenderer } from './pdf-label-renderer';

/** Printing our own parcel labels. */
export const LABEL_PROVIDERS: Provider[] = [
  LabelReadsAdapter,
  LabelFilesAdapter,
  PdfLabelRenderer,
  {
    provide: PrintLabelsService,
    useFactory: (
      reach: ActionReachAdapter,
      labels: LabelReadsAdapter,
      renderer: PdfLabelRenderer,
      files: LabelFilesAdapter,
    ) => new PrintLabelsService<RequestContext>(reach, labels, renderer, files),
    inject: [ActionReachAdapter, LabelReadsAdapter, PdfLabelRenderer, LabelFilesAdapter],
  },
];
