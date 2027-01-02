import { CodOrderReturnsWriter } from '@cod/plugin-order-intake';
import { FOUND_EXCHANGE_REGISTRAR, type FoundExchangeRegistrar } from '@cod/plugin-order-ops';
import { Inject, Injectable, type OnModuleInit, type Provider } from '@nestjs/common';
import { FoundExchangeService } from '../application/found-exchange.service';
import { ReturnSettlement } from '../application/return-settlement';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';

@Injectable()
export class FoundExchangeRegistration implements OnModuleInit {
  constructor(
    private readonly exchanges: FoundExchangeService,
    @Inject(FOUND_EXCHANGE_REGISTRAR) private readonly registrar: FoundExchangeRegistrar,
  ) {}

  onModuleInit(): void {
    this.registrar.register(this.exchanges);
  }
}

export const FOUND_EXCHANGE_PROVIDERS: Provider[] = [
  {
    provide: FoundExchangeService,
    useFactory: (orders: ReturnedOrdersAdapter, links: CodOrderReturnsWriter, settlement: ReturnSettlement) =>
      new FoundExchangeService({ orders, links, journal: orders }, settlement),
    inject: [ReturnedOrdersAdapter, CodOrderReturnsWriter, ReturnSettlement],
  },
  FoundExchangeRegistration,
];
