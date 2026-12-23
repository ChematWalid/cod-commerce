import {
  ClientIpResolver,
  type ClientRequest,
  type RateLimitDecision,
  RateLimitedError,
  RateLimiter,
} from '@cod/plugin-rate-limit';
import { normalizeEmail } from '@cod/shared';
import type { Type } from '@nestjs/common';
import {
  type AuthenticationStrategy,
  type Injector,
  NATIVE_AUTH_STRATEGY_NAME,
  type NativeAuthenticationData,
  NativeAuthenticationStrategy,
  type RequestContext,
  type User,
  Logger,
} from '@vendure/core';
import { AUTH_SIGNALS, SECRET_HASHER } from '../application/tokens';
import { LOGIN_RATE_LIMITED_MESSAGE } from '../domain/constants';
import { loginEmailKey, loginPairKey } from '../domain/login-throttle-keys';
import type { AuthSignalsPort, LoginResult } from '../domain/ports/auth-signals.port';
import type { SecretHasherPort } from '../domain/ports/secret-hasher.port';

const NO_CLIENT: ClientRequest = { ip: undefined, headers: {} };
const RETRY_AFTER_HEADER = 'Retry-After';
const LOGIN_LOCKED_EVENT = 'auth.login.locked';
const LOG_CONTEXT = 'ThrottledLogin';

/** Who is attempting a login, in the forms the limiter keys by. */
interface LoginAttempt {
  readonly ctx: RequestContext;
  readonly emailKey: string;
  readonly ip: string;
  readonly pairKey: string;
}

/**
 * The stock password check behind the limits of D29. Every limit behaves the same for an unknown email, so the
 * answers cannot reveal which accounts exist. Only a lockout of this exact account-and-address pair blocks a
 * correct password: anything keyed by email alone would let a stranger hold the owner out of their account.
 */
export class ThrottledNativeAuthenticationStrategy extends NativeAuthenticationStrategy {
  private limiter!: RateLimiter;
  private clientIp!: ClientIpResolver;
  private hasher!: SecretHasherPort;
  private signals!: AuthSignalsPort;

  override async init(injector: Injector): Promise<void> {
    await super.init(injector);
    // Abstract, so it does not fit `Type<T>`; at runtime the class is the injection token.
    this.limiter = injector.get(RateLimiter as unknown as Type<RateLimiter>);
    this.clientIp = injector.get(ClientIpResolver);
    this.hasher = injector.get<SecretHasherPort>(SECRET_HASHER);
    this.signals = injector.get<AuthSignalsPort>(AUTH_SIGNALS);
  }

  override async authenticate(ctx: RequestContext, data: NativeAuthenticationData): Promise<User | false> {
    const attempt = this.attemptOf(ctx, data);
    const pair = await this.takePairToken(attempt);
    // Trim only: Vendure lowercases an email itself and must keep the case of a non-email username.
    const user = await super.authenticate(ctx, { ...data, username: data.username.trim() });
    if (user === false) {
      await this.recordFailure(attempt, pair);
      return false;
    }
    await this.limiter.refund('login-pair', attempt.pairKey);
    await this.limiter.clearLockout(attempt.pairKey);
    this.signals.login('ok');
    return user;
  }

  private attemptOf(ctx: RequestContext, data: NativeAuthenticationData): LoginAttempt {
    const emailKey = loginEmailKey(this.hasher, normalizeEmail(data.username));
    const ip = this.clientIp.resolve(ctx.req ?? NO_CLIENT);
    return { ctx, emailKey, ip, pairKey: loginPairKey(emailKey, ip) };
  }

  /**
   * Spends the pair's token before the password is checked, so a parallel burst gets at most ten checks
   * (RL-1). A correct password gives it back; a refused call checks nothing and counts as no failure.
   */
  private async takePairToken(attempt: LoginAttempt): Promise<RateLimitDecision> {
    const lock = await this.limiter.isLocked(attempt.pairKey);
    if (lock.locked) {
      this.refuse(attempt.ctx, lock.retryAfterSeconds, 'locked');
    }
    const perAddress = await this.limiter.consume('login-ip', attempt.ip);
    if (!perAddress.allowed) {
      this.refuse(attempt.ctx, perAddress.retryAfterSeconds, 'rate_limited');
    }
    const pair = await this.limiter.consume('login-pair', attempt.pairKey);
    if (!pair.allowed) {
      this.refuse(attempt.ctx, pair.retryAfterSeconds, 'rate_limited');
    }
    return pair;
  }

  /**
   * Only a failed check after the pair's last token locks, so a correct tenth password still gets in and the
   * attempt after the tenth failure is the one refused. Calls refused before the check never lock: every
   * lockout doubles, so a refused call re-locking would let one burst reach the cap.
   */
  private async recordFailure(attempt: LoginAttempt, pair: RateLimitDecision): Promise<void> {
    if (pair.exhausted) {
      await this.limiter.lockout(attempt.pairKey);
      // No email and no address: the key kind says what locked, the counter and the time say how often (S5).
      Logger.warn(JSON.stringify({ event: LOGIN_LOCKED_EVENT, keyKind: 'pair' }), LOG_CONTEXT);
    }
    const account = await this.limiter.consume('login-account', attempt.emailKey);
    if (!account.allowed) {
      this.refuse(attempt.ctx, account.retryAfterSeconds, 'rate_limited');
    }
    this.signals.login('bad_credentials');
  }

  /** Sets the header here because `login` is a stock resolver, which no plugin filter can be attached to (D30). */
  private refuse(ctx: RequestContext, retryAfterSeconds: number, result: LoginResult): never {
    this.signals.login(result);
    ctx.req?.res?.setHeader(RETRY_AFTER_HEADER, String(retryAfterSeconds));
    throw new RateLimitedError(retryAfterSeconds, LOGIN_RATE_LIMITED_MESSAGE);
  }
}

/** `strategies` with the stock password strategy replaced by the throttled one, first (D29; the Shop's: D3421). */
export function withThrottledNative(strategies: readonly AuthenticationStrategy[]): AuthenticationStrategy[] {
  return [
    new ThrottledNativeAuthenticationStrategy(),
    ...strategies.filter((strategy) => strategy.name !== NATIVE_AUTH_STRATEGY_NAME),
  ];
}
