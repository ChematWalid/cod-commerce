import { SessionCacheEvictor } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import {
  API_KEY_AUTH_STRATEGY_NAME,
  AuthenticatedSession,
  EventBus,
  LogoutEvent,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { In, Not } from 'typeorm';
import type { OperationContext } from '../domain/ports/operation-context';
import type { SessionTerminatorPort } from '../domain/ports/session-terminator.port';

const requestContextOf = (operation: OperationContext): RequestContext => operation as unknown as RequestContext;

/** Single-session deletes against Vendure's session table and session cache (D22). */
@Injectable()
export class SessionTerminator implements SessionTerminatorPort {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly sessionCache: SessionCacheEvictor,
    private readonly eventBus: EventBus,
  ) {}

  /** The row goes first: evicting first would let a concurrent request re-cache a session about to be deleted. */
  async endCurrent(operation: OperationContext): Promise<boolean> {
    const ctx = requestContextOf(operation);
    const { session } = ctx;
    if (session?.token === undefined || session.authenticationStrategy === API_KEY_AUTH_STRATEGY_NAME) {
      return false;
    }
    await this.connection.getRepository(ctx, AuthenticatedSession).delete({ token: session.token });
    await this.flushCache([session.token]);
    if (session.user !== undefined) {
      await this.eventBus.publish(new LogoutEvent(ctx));
    }
    return true;
  }

  async endOthers(operation: OperationContext, userId: string, keepToken: string): Promise<string[]> {
    const repository = this.connection.getRepository(requestContextOf(operation), AuthenticatedSession);
    const others = await repository.find({
      where: {
        user: { id: userId },
        token: Not(keepToken),
        authenticationStrategy: Not(API_KEY_AUTH_STRATEGY_NAME),
      },
    });
    if (others.length > 0) {
      await repository.delete({ id: In(others.map((other) => other.id)) });
    }
    return others.map((other) => other.token);
  }

  async flushCache(tokens: readonly string[]): Promise<void> {
    await this.sessionCache.evict(tokens);
  }
}
