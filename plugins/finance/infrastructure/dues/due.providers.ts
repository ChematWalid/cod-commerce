import type { Provider } from '@nestjs/common';
import { DueListService } from '../../application/dues/due-list.service';
import type { DuePorts } from '../../application/dues/due-ports';
import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { OpenDueService } from '../../application/dues/open-due.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { DueRepository } from './due.repository';
import { DueSignals } from './due.signals';
import { LostParcelConsumer } from './lost-parcel.consumer';
import { RefundDueConsumer } from './refund-due.consumer';
import { RefundSourcesAdapter } from './refund-sources.adapter';

const DUE_PORTS = Symbol('DuePorts');

const SERVICES = [OpenDueService, LostParcelService, RecordDueEntryService, DueListService] as const;

type Ports = [DuePorts['dues'], DuePorts['sources'], DuePorts['ledger'], DuePorts['keys'], DuePorts['activity']];

export const DUE_PROVIDERS: Provider[] = [
  DueSignals,
  DueRepository,
  RefundSourcesAdapter,
  RefundDueConsumer,
  LostParcelConsumer,
  {
    provide: DUE_PORTS,
    useFactory: (...[dues, sources, ledger, keys, activity]: Ports): DuePorts => ({
      ...{ dues, sources, ledger, keys, activity },
    }),
    inject: [DueRepository, RefundSourcesAdapter, LEDGER, FINANCE_KEYS, FinanceActivityAdapter],
  },
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: DuePorts) => new Service(ports),
    inject: [DUE_PORTS],
  })),
];
