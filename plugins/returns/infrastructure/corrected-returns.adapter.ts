import { CORRECTED_RETURNS_REGISTRAR, type CorrectedReturnsRegistrar } from '@cod/plugin-tracking';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { CorrectedReturnsService } from '../application/corrected-returns.service';
import { ReturnSettlement } from '../application/return-settlement';
import { ReturnProcessedOutbox } from './return-processed.outbox';
import { RegisteredReturnedStock } from './returned-stock.registry';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

type CorrectedDeps = [
  ReturnedOrdersAdapter,
  ReturnRepository,
  ReturnProcessedOutbox,
  RegisteredReturnedStock,
  ReturnsSignals,
  ReturnSettlement,
];

@Injectable()
export class CorrectedReturnsRegistration implements OnModuleInit {
  constructor(
    private readonly returns: CorrectedReturnsService,
    @Inject(CORRECTED_RETURNS_REGISTRAR) private readonly registrar: CorrectedReturnsRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register(this.returns);
  }
}

export const CORRECTED_RETURNS_PROVIDERS: Provider[] = [
  {
    provide: CorrectedReturnsService,
    useFactory: (...[orders, returns, events, stock, signals, settlement]: CorrectedDeps) =>
      new CorrectedReturnsService(
        { orders, returns, journal: orders, events, stock, signals, now: () => new Date() },
        settlement,
      ),
    inject: [
      ReturnedOrdersAdapter,
      ReturnRepository,
      ReturnProcessedOutbox,
      RegisteredReturnedStock,
      ReturnsSignals,
      ReturnSettlement,
    ],
  },
  CorrectedReturnsRegistration,
];
