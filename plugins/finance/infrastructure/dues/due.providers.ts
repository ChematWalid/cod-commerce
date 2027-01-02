import type { Provider } from '@nestjs/common';
import { CompensationListService } from '../../application/dues/compensation-list.service';
import { DueListService } from '../../application/dues/due-list.service';
import type { DuePorts } from '../../application/dues/due-ports';
import { LostParcelService } from '../../application/dues/lost-parcel.service';
import { OpenDueService } from '../../application/dues/open-due.service';
import { RecordCompensationEntryService } from '../../application/dues/record-compensation-entry.service';
import { RecordDueEntryService } from '../../application/dues/record-due-entry.service';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { OwedRefunds } from '../../domain/ports/owed-refunds.port';
import { ChargesRepository } from '../charges/charges.repository';
import { PgCarrierLock } from '../charges/pg-carrier-lock';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { DueRepository } from './due.repository';
import { DueSignals } from './due.signals';
import { GoodsCostsAdapter } from './goods-costs.adapter';
import { LostParcelConsumer } from './lost-parcel.consumer';
import { RefundDueConsumer } from './refund-due.consumer';
import { RefundSourcesAdapter } from './refund-sources.adapter';

const DUE_PORTS = Symbol('DuePorts');

const SERVICES = [
  OpenDueService,
  LostParcelService,
  RecordDueEntryService,
  RecordCompensationEntryService,
  DueListService,
  CompensationListService,
] as const;

type Ports = [
  DuePorts['dues'],
  DuePorts['sources'],
  DuePorts['costs'],
  DuePorts['lock'],
  DuePorts['charges'],
  DuePorts['ledger'],
  DuePorts['keys'],
  DuePorts['activity'],
];

export const DUE_PROVIDERS: Provider[] = [
  DueSignals,
  DueRepository,
  { provide: OwedRefunds, useExisting: DueRepository },
  RefundSourcesAdapter,
  GoodsCostsAdapter,
  RefundDueConsumer,
  LostParcelConsumer,
  {
    provide: DUE_PORTS,
    useFactory: (...[dues, sources, costs, lock, charges, ledger, keys, activity]: Ports): DuePorts => ({
      ...{ dues, sources, costs, lock },
      ...{ charges, ledger, keys, activity },
    }),
    inject: [
      DueRepository,
      RefundSourcesAdapter,
      GoodsCostsAdapter,
      PgCarrierLock,
      ChargesRepository,
      LEDGER,
      FINANCE_KEYS,
      FinanceActivityAdapter,
    ],
  },
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: DuePorts) => new Service(ports),
    inject: [DUE_PORTS],
  })),
];
