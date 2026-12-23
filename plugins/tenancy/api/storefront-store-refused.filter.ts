import { type ArgumentsHost, Catch, type ExceptionFilter, HttpStatus } from '@nestjs/common';
import { quietly } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { STORE_REFUSALS_METRIC, TENANCY_METER_NAME } from '../domain/constants';
import type { StoreRefusalReason } from '../domain/ports/tenancy-signals.port';

/** A storefront call with no signed, active store: answered 404 with an empty body (D3201). */
export class StorefrontStoreRefusedError extends Error {
  constructor(readonly reason: StoreRefusalReason = 'unknown') {
    super('storefront store refused');
    this.name = 'StorefrontStoreRefusedError';
  }
}

/**
 * Answers a {@link StorefrontStoreRefusedError} like the internal-only middleware answers a bad signature: 404 and an
 * empty body, so a caller cannot tell an unknown store from an archived one or a missing signature (D112).
 */
/** The part of the HTTP response the filter writes. */
interface RefusalResponse {
  status(code: number): { end(): void };
}

@Catch(StorefrontStoreRefusedError)
export class StorefrontStoreRefusedFilter implements ExceptionFilter<StorefrontStoreRefusedError> {
  private refusals: Counter | undefined;

  catch(error: StorefrontStoreRefusedError, host: ArgumentsHost): void {
    // The silent 404 is the point (D112), so the count is the only trace: a bad signature or an archived store after a
    // deploy shows as a rise. Taken on first use, so a provider registered after boot still counts.
    quietly(() => {
      this.refusals ??= metrics.getMeter(TENANCY_METER_NAME).createCounter(STORE_REFUSALS_METRIC, {
        description: 'Storefront calls refused for want of a signed, active store',
      });
      this.refusals.add(1, { reason: error.reason });
    });
    host.switchToHttp().getResponse<RefusalResponse>().status(HttpStatus.NOT_FOUND).end();
  }
}
