import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Administrator, type RequestContext, TransactionalConnection } from '@vendure/core';
import { type FindOptionsWhere, IsNull } from 'typeorm';

/**
 * Reads an export job's actor's roles on the store channel, for the worker, which has no session to ask. The
 * `administrator`, `role` and `channel` rows are Vendure's account-level tables, so this file is on the lint allow-list
 * for direct repository access; the read is of one administrator of the job's business, by id, and writes nothing.
 */
@Injectable()
export class ExportActorAccess {
  constructor(private readonly connection: TransactionalConnection) {}

  /** Whether `administratorId`, a live administrator of `businessId`, holds every one of `keys` on `channelId`. */
  async holdsWholeStore(
    ctx: RequestContext,
    actor: { readonly administratorId: number; readonly businessId: string },
    channelId: string,
    keys: readonly PermissionKey[],
  ): Promise<boolean> {
    // `customFields.businessId` is declared by tenancy, so the generated `where` type cannot know it.
    const where: FindOptionsWhere<Administrator> = {
      id: actor.administratorId,
      deletedAt: IsNull(),
      customFields: { businessId: actor.businessId },
    };
    const administrator = await this.connection
      .getRepository(ctx, Administrator)
      .findOne({ where, relations: { user: { roles: { channels: true } } } });
    const held = new Set(
      (administrator?.user.roles ?? [])
        .filter((role) => role.channels.some((channel) => String(channel.id) === channelId))
        .flatMap((role) => role.permissions.map(String)),
    );
    return keys.every((key) => held.has(vendurePermissionName(key)));
  }
}
