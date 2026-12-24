import { requestContextOf } from '@cod/plugin-tenancy';
import { type BusinessId, quietly, type TenantScope } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, type Gauge, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { TenantSecretProviderRegistry } from '../application/provider-registry';
import {
  KEK_REWRAP_METRIC,
  KEK_REWRAP_PENDING_METRIC,
  PLATFORM_METER_NAME,
  SECRET_OPERATIONS_METRIC,
  SECRET_UNREADABLE_METRIC,
  SECRETS_LOG_CONTEXT,
} from '../domain/constants';
import { SECRET_OPERATIONS, type SecretOperation, type SecretSignalsPort } from '../domain/ports/secret-signals.port';

interface Instruments {
  readonly operations: Counter;
  readonly unreadable: Counter;
  readonly rewraps: Counter;
  readonly pending: Gauge;
}

const audit = (fields: Readonly<Record<string, string>>): void => {
  Logger.info(JSON.stringify(fields), SECRETS_LOG_CONTEXT);
};

/** Who did it: the signed-in user, or the system for a job. */
const actorOf = (scope: TenantScope): string => {
  const userId = requestContextOf(scope)?.activeUserId;
  return userId === undefined ? 'system' : `user:${String(userId)}`;
};

/** {@link SecretSignalsPort} on the platform meter and the structured log. */
@Injectable()
export class OtelSecretSignals implements SecretSignalsPort, OnApplicationBootstrap {
  private cached: Instruments | undefined;

  constructor(private readonly providers: TenantSecretProviderRegistry) {}

  /** Every series starts at 0, so the first failure raises its alert. */
  onApplicationBootstrap(): void {
    quietly(() => {
      const { operations, unreadable, rewraps } = this.instruments();
      for (const op of SECRET_OPERATIONS) for (const result of ['ok', 'failed']) operations.add(0, { op, result });
      for (const provider of this.providers.names()) unreadable.add(0, { provider });
      for (const result of ['ok', 'failed']) rewraps.add(0, { result });
    });
  }

  changed(scope: TenantScope, operation: SecretOperation, secretId: string, provider?: string): void {
    quietly(() => {
      this.instruments().operations.add(1, { op: operation, result: 'ok' });
      audit({
        event: `secrets.${operation}`,
        actor: actorOf(scope),
        businessId: scope.businessId,
        secretId,
        ...(provider === undefined ? {} : { provider }),
      });
    });
  }

  failed(operation: SecretOperation): void {
    quietly(() => {
      this.instruments().operations.add(1, { op: operation, result: 'failed' });
    });
  }

  unreadable(scope: TenantScope, provider: string, ref: string): void {
    quietly(() => {
      this.instruments().unreadable.add(1, { provider });
      const line = { event: 'secrets.read_failed', businessId: scope.businessId, provider, ref };
      Logger.warn(JSON.stringify(line), SECRETS_LOG_CONTEXT);
    });
  }

  rewrapped(businessId: BusinessId, kid: string): void {
    quietly(() => {
      this.instruments().rewraps.add(1, { result: 'ok' });
      audit({ event: 'secrets.kek.rotated', actor: 'system', businessId, kid });
    });
  }

  rewrapFailed(): void {
    quietly(() => {
      this.instruments().rewraps.add(1, { result: 'failed' });
    });
  }

  pending(count: number): void {
    quietly(() => {
      this.instruments().pending.record(count);
    });
  }

  private instruments(): Instruments {
    if (this.cached === undefined) {
      const meter = metrics.getMeter(PLATFORM_METER_NAME);
      this.cached = {
        operations: meter.createCounter(SECRET_OPERATIONS_METRIC),
        unreadable: meter.createCounter(SECRET_UNREADABLE_METRIC),
        rewraps: meter.createCounter(KEK_REWRAP_METRIC),
        pending: meter.createGauge(KEK_REWRAP_PENDING_METRIC),
      };
    }
    return this.cached;
  }
}
