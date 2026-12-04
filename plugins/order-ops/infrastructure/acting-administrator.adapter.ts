import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService } from '@vendure/core';
import type { CommentAuthorPort } from '../domain/ports/order-comment-store.port';
import { actionContextOf } from './order-store-channels';
import { administratorIdOf } from './settings-activity.adapter';

/** {@link CommentAuthorPort}: the administrator behind the request's session. */
@Injectable()
export class CommentAuthor implements CommentAuthorPort {
  constructor(private readonly administrators: AdministratorService) {}

  async authorOf(scope: TenantScope): Promise<number> {
    const id = await administratorIdOf(this.administrators, actionContextOf(scope));
    if (id === null) throw new Error('An order comment needs an administrator');
    return id;
  }
}
