import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type {
  FoundExchange,
  FoundExchangeRegistrar,
  FoundExchanges,
} from '../../application/dispatch/found-parcel-orders.port';

export const FOUND_EXCHANGE_REGISTRAR = Symbol('FOUND_EXCHANGE_REGISTRAR');

@Injectable()
export class RegisteredFoundExchanges implements FoundExchanges, FoundExchangeRegistrar {
  private exchanges: FoundExchanges | undefined;

  register(exchanges: FoundExchanges): void {
    if (this.exchanges !== undefined) throw new Error('What links a found exchange is already registered');
    this.exchanges = exchanges;
  }

  async follow(scope: TenantScope, found: FoundExchange): Promise<void> {
    if (this.exchanges === undefined) throw new Error(`Nothing links the found exchange ${found.exchangeId}`);
    await this.exchanges.follow(scope, found);
  }
}
