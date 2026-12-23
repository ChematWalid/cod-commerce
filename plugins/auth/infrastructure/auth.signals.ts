import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import {
  AUTH_EMAIL_DELIVERIES_METRIC,
  AUTH_LOGINS_METRIC,
  AUTH_METER_NAME,
  AUTH_OAUTH_METRIC,
  AUTH_REGISTRATIONS_METRIC,
} from '../domain/constants';
import { AUTH_EMAIL_KINDS } from '../domain/email';
import { OAUTH_PROVIDER_NAMES, type OAuthProviderName } from '../domain/oauth';
import {
  type AuthSignalsPort,
  type AuthSpanName,
  DELIVERY_RESULTS,
  type DeliveryKind,
  type DeliveryResult,
  LOGIN_RESULTS,
  type LoginResult,
  OAUTH_RESULTS,
  type OAuthResult,
  REGISTRATION_RESULTS,
  type RegistrationResult,
} from '../domain/ports/auth-signals.port';

interface Counters {
  readonly logins: Counter;
  readonly registrations: Counter;
  readonly oauth: Counter;
  readonly emails: Counter;
}

/** {@link AuthSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelAuthSignals implements AuthSignalsPort, OnApplicationBootstrap {
  private counters: Counters | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      const { logins, registrations, oauth, emails } = this.instruments();
      for (const result of LOGIN_RESULTS) logins.add(0, { result });
      for (const result of REGISTRATION_RESULTS) registrations.add(0, { result });
      for (const provider of OAUTH_PROVIDER_NAMES) {
        for (const result of OAUTH_RESULTS) oauth.add(0, { provider, result });
      }
      for (const kind of AUTH_EMAIL_KINDS) {
        for (const result of DELIVERY_RESULTS) emails.add(0, { kind, result });
      }
    });
  }

  login(result: LoginResult): void {
    quietly(() => {
      this.instruments().logins.add(1, { result });
    });
  }

  registration(result: RegistrationResult): void {
    quietly(() => {
      this.instruments().registrations.add(1, { result });
    });
  }

  oauth(provider: OAuthProviderName, result: OAuthResult): void {
    quietly(() => {
      this.instruments().oauth.add(1, { provider, result });
    });
  }

  emailDelivery(kind: DeliveryKind, result: DeliveryResult): void {
    quietly(() => {
      this.instruments().emails.add(1, { kind, result });
    });
  }

  traced<T>(name: AuthSpanName, run: () => Promise<T>): Promise<T> {
    return trace.getTracer(AUTH_METER_NAME).startActiveSpan(name, async (span) => {
      try {
        return await run();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
      }
    });
  }

  private instruments(): Counters {
    const meter = metrics.getMeter(AUTH_METER_NAME);
    this.counters ??= {
      logins: meter.createCounter(AUTH_LOGINS_METRIC, { description: 'Password logins by result' }),
      registrations: meter.createCounter(AUTH_REGISTRATIONS_METRIC, { description: 'Merchant sign-ups by result' }),
      oauth: meter.createCounter(AUTH_OAUTH_METRIC, { description: 'Provider callbacks by result' }),
      emails: meter.createCounter(AUTH_EMAIL_DELIVERIES_METRIC, { description: 'Account email attempts by result' }),
    };
    return this.counters;
  }
}
