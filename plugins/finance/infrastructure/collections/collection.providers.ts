import type { Provider } from '@nestjs/common';
import { ReverseReturnFeeService } from '../../application/charges/reverse-return-fee.service';
import { CollectionListService } from '../../application/collections/collection-list.service';
import type { CollectionPorts } from '../../application/collections/collection-ports';
import { HeldCashService } from '../../application/collections/held-cash.service';
import { OpeningBalanceService } from '../../application/collections/opening-balance.service';
import { PreviewCollectionService } from '../../application/collections/preview-collection.service';
import { RecordCollectionService } from '../../application/collections/record-collection.service';
import { ReleaseDeliveryService } from '../../application/collections/release-delivery.service';
import { UndoCollectionService } from '../../application/collections/undo-collection.service';
import { VoidEndService } from '../../application/collections/void-end.service';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { WALLETS } from '../../domain/ports/wallets.port';
import { CarriersAdapter } from '../charges/carriers.adapter';
import { ChargesRepository } from '../charges/charges.repository';
import { PgCarrierLock } from '../charges/pg-carrier-lock';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { CollectionRecordedOutbox } from './collection-recorded.outbox';
import { OtelCollectionSignals } from './collection.signals';
import { CollectionsRepository } from './collections.repository';
import { EndCorrectedConsumer } from './end-corrected.consumer';
import { HeldCashAdapter } from './held-cash.adapter';
import { ParcelEndsAdapter } from './parcel-ends.adapter';

const COLLECTION_PORTS = Symbol('CollectionPorts');

const SERVICES = [
  HeldCashService,
  PreviewCollectionService,
  RecordCollectionService,
  OpeningBalanceService,
  UndoCollectionService,
  ReleaseDeliveryService,
  CollectionListService,
] as const;

type Ports = [
  CollectionPorts['cash'],
  CollectionPorts['ends'],
  CollectionPorts['collections'],
  CollectionPorts['events'],
  CollectionPorts['signals'],
  CollectionPorts['carriers'],
  CollectionPorts['lock'],
  CollectionPorts['charges'],
  CollectionPorts['wallets'],
  CollectionPorts['ledger'],
  CollectionPorts['keys'],
  CollectionPorts['activity'],
];

export const COLLECTION_PROVIDERS: Provider[] = [
  HeldCashAdapter,
  CollectionsRepository,
  CollectionRecordedOutbox,
  OtelCollectionSignals,
  ParcelEndsAdapter,
  EndCorrectedConsumer,
  {
    provide: VoidEndService,
    useFactory: (orders: HeldCashAdapter, fees: ReverseReturnFeeService, deliveries: ReleaseDeliveryService) =>
      new VoidEndService(orders, fees, deliveries),
    inject: [HeldCashAdapter, ReverseReturnFeeService, ReleaseDeliveryService],
  },
  {
    provide: COLLECTION_PORTS,
    useFactory: (...ports: Ports): CollectionPorts => {
      const [cash, ends, collections, events, signals, carriers, lock, charges, wallets, ledger, keys, activity] =
        ports;
      return { cash, ends, collections, events, signals, carriers, lock, charges, wallets, ledger, keys, activity };
    },
    inject: [
      HeldCashAdapter,
      ParcelEndsAdapter,
      CollectionsRepository,
      CollectionRecordedOutbox,
      OtelCollectionSignals,
      CarriersAdapter,
      PgCarrierLock,
      ChargesRepository,
      WALLETS,
      LEDGER,
      FINANCE_KEYS,
      FinanceActivityAdapter,
    ],
  },
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: CollectionPorts) => new Service(ports),
    inject: [COLLECTION_PORTS],
  })),
];
