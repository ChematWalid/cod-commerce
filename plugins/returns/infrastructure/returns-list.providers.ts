import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ReturnsListService } from '../application/returns-list.service';
import { ReturnsReadsAdapter } from './returns-reads.adapter';

/** The returns page's reads. */
export const RETURNS_LIST_PROVIDERS: Provider[] = [
  ReturnsReadsAdapter,
  {
    provide: ReturnsListService,
    useFactory: (reads: ReturnsReadsAdapter) => new ReturnsListService<RequestContext>(reads),
    inject: [ReturnsReadsAdapter],
  },
];
