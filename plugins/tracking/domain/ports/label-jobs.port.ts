import type { ExportJobStatus, TenantScope } from '@cod/shared';

/** The member who asked for labels, as their request said: the worker checks their reach again. */
export interface LabelRequester {
  readonly userId: string;
  /** The channel of the store they were on. */
  readonly channelId: string;
}

/** A PDF of labels asked for: which orders, for whom, and where it stands. */
export interface LabelJob {
  readonly id: string;
  readonly status: ExportJobStatus;
  readonly orderIds: readonly string[];
  readonly requester: LabelRequester;
  readonly errorCode: string | null;
}

export interface LabelJobs {
  /** Those `queued` or `running`. */
  countOpen(scope: TenantScope): Promise<number>;
  /** Keeps a `queued` job and answers it. */
  create(scope: TenantScope, orderIds: readonly string[], requester: LabelRequester): Promise<LabelJob>;
  /** Null for another business's and an unknown one. */
  find(scope: TenantScope, id: string): Promise<LabelJob | null>;
  /** Moves an open job; false when it is over, and then nothing changes. */
  move(
    scope: TenantScope,
    id: string,
    to: { readonly status: ExportJobStatus; readonly errorCode?: string },
  ): Promise<boolean>;
}

export interface LabelJobQueue {
  /** Hands a saved job to the worker; never fails, a lost one is queued again by the reconciler. */
  enqueue(scope: TenantScope, id: string): Promise<void>;
}

export interface LabelRequesters<Ctx> {
  of(ctx: Ctx): LabelRequester;
  scopeOf(ctx: Ctx): TenantScope;
  /** The requester's context as their roles are now; undefined when they may print nothing any more. */
  contextOf(scope: TenantScope, requester: LabelRequester): Promise<Ctx | undefined>;
}
