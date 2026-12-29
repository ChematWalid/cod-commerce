import { EveryStorePermissions, MemberContexts } from '@cod/plugin-tenancy';
import { type BusinessId, type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Administrator, type RequestContext, TransactionalConnection } from '@vendure/core';
import { type FindOptionsWhere, IsNull } from 'typeorm';

/** The member an export row names. */
interface ExportActor {
  readonly administratorId: number;
  readonly businessId: BusinessId;
}

/**
 * Reads an export job's actor's roles on the store channel, for the worker, which has no session to ask. The
 * `administrator`, `role` and `channel` rows are Vendure's account-level tables, so this file is on the lint allow-list
 * for direct repository access; the read is of one administrator of the job's business, by id, and writes nothing.
 */
@Injectable()
export class ExportActorAccess {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly members: MemberContexts,
    private readonly everyStore: EveryStorePermissions,
  ) {}

  /** Whether `administratorId`, a live administrator of `businessId`, holds every one of `keys` on `channelId`. */
  async holdsWholeStore(
    ctx: RequestContext,
    actor: ExportActor,
    channelId: string,
    keys: readonly PermissionKey[],
  ): Promise<boolean> {
    const administrator = await this.administratorOf(ctx, actor);
    const held = new Set(
      (administrator?.user.roles ?? [])
        .filter((role) => role.channels.some((channel) => String(channel.id) === channelId))
        .flatMap((role) => role.permissions.map(String)),
    );
    return keys.every((key) => held.has(vendurePermissionName(key)));
  }

  /** Whether the actor, a member of the store on `channelId`, holds `key` on every live store of the business. */
  async holdsOnEveryStore(
    ctx: RequestContext,
    actor: ExportActor,
    channelId: string,
    key: PermissionKey,
  ): Promise<boolean> {
    const administrator = await this.administratorOf(ctx, actor);
    if (administrator === null) return false;
    const userId = String(administrator.user.id);
    const member = await this.members.of({ businessId: actor.businessId, userId, channelId });
    return member !== undefined && (await this.everyStore.heldOf(member, [key])).has(key);
  }

  private administratorOf(ctx: RequestContext, actor: ExportActor): Promise<Administrator | null> {
    // `customFields.businessId` is declared by tenancy, so the generated `where` type cannot know it.
    const where: FindOptionsWhere<Administrator> = {
      id: actor.administratorId,
      deletedAt: IsNull(),
      customFields: { businessId: actor.businessId },
    };
    return this.connection
      .getRepository(ctx, Administrator)
      .findOne({ where, relations: { user: { roles: { channels: true } } } });
  }
}
