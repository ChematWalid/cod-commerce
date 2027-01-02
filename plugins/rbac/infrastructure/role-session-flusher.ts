import { SESSION_EVICTION_TIMEOUT_MS, SessionCacheEvictor } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { Administrator, AuthenticatedSession, Logger, TransactionalConnection } from '@vendure/core';
import { SESSION_REDELETE_DELAY_MS } from '../domain/constants';
import type { SessionFlusherPort } from '../domain/ports/session-flusher.port';

const LOG_CONTEXT = 'RoleSessionFlusher';

export const SESSION_FLUSH_SETTLE_MS = SESSION_REDELETE_DELAY_MS + SESSION_EVICTION_TIMEOUT_MS;

/**
 * {@link SessionFlusherPort} over Vendure's session table and cache (D55). The delete repeats after a delay to catch a
 * reader that loaded the old permissions before the commit and cached them after the first delete.
 */
@Injectable()
export class RoleSessionFlusher implements SessionFlusherPort {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly sessionCache: SessionCacheEvictor,
  ) {}

  async flushAdministrators(administratorIds: readonly number[]): Promise<void> {
    if (administratorIds.length === 0) return;
    const tokens = await this.loadTokens(administratorIds);
    if (tokens.length === 0) return;
    await this.sessionCache.evict(tokens);
    // Unreferenced: a pending repeat must not keep a process alive at shutdown.
    setTimeout(() => void this.sessionCache.evict(tokens), SESSION_REDELETE_DELAY_MS).unref();
  }

  private async loadTokens(administratorIds: readonly number[]): Promise<readonly string[]> {
    try {
      const sessions = await this.connection.rawConnection
        .getRepository(AuthenticatedSession)
        .createQueryBuilder('session')
        .innerJoin(Administrator, 'administrator', 'administrator.userId = session.userId')
        .where('administrator.id IN (:...administratorIds)', { administratorIds })
        .andWhere('session.expires > :now', { now: new Date() })
        .select(['session.id', 'session.token'])
        .getMany();
      return sessions.map((session) => session.token);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.error(JSON.stringify({ event: 'rbac.session_flush.read_failed', errorClass }), LOG_CONTEXT);
      return [];
    }
  }
}
