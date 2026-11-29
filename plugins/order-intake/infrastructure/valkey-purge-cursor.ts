import { Inject, Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { PurgeCursorPort } from '../domain/ports/purge-cursor.port';
import { PURGE_CURSOR_KEY_PART, PURGE_CURSOR_PATTERN, PURGE_CURSOR_TTL_SECONDS } from '../domain/purge-constants';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';
import { VISITOR_VALKEY, type VisitorValkey } from './visitor-valkey';

const LOG_CONTEXT = 'OrderIntakePurge';

const describe = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

/**
 * {@link PurgeCursorPort} as one Valkey string per purge, `{env}:purge-cursor:{taskId}` (#357), on the order intake's
 * best-effort client. A fault is logged at warn and never thrown: an unreadable cursor starts the run at the first
 * business, an unwritten one costs the next run its head start, and neither is worth failing a purge over.
 */
@Injectable()
export class ValkeyPurgeCursor implements PurgeCursorPort {
  constructor(
    @Inject(VISITOR_VALKEY) private readonly valkey: VisitorValkey,
    @Inject(ORDER_INTAKE_OPTIONS) private readonly options: OrderIntakePluginOptions,
  ) {}

  async read(taskId: string): Promise<string | null> {
    let stored: string | null;
    try {
      stored = await this.valkey.get(this.keyOf(taskId));
    } catch (error: unknown) {
      Logger.warn(
        `The ${taskId} cursor could not be read (${describe(error)}); it starts at the first business`,
        LOG_CONTEXT,
      );
      return null;
    }
    if (stored === null || PURGE_CURSOR_PATTERN.test(stored)) return stored;
    // Not a business id this adapter wrote: walking from it would skip or repeat businesses, so start over.
    Logger.warn(`The ${taskId} cursor holds no business id; it starts at the first business`, LOG_CONTEXT);
    return null;
  }

  async write(taskId: string, businessId: string | null): Promise<void> {
    const key = this.keyOf(taskId);
    try {
      await (businessId === null ? this.valkey.del(key) : this.valkey.set(key, businessId, PURGE_CURSOR_TTL_SECONDS));
    } catch (error: unknown) {
      Logger.warn(
        `The ${taskId} cursor could not be written (${describe(error)}); the next run starts earlier`,
        LOG_CONTEXT,
      );
    }
  }

  private keyOf(taskId: string): string {
    return `${this.options.appEnv}:${PURGE_CURSOR_KEY_PART}:${taskId}`;
  }
}
