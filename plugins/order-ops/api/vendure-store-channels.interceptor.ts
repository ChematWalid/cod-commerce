import { asOperationContext, PlatformStoreLookup } from '@cod/plugin-tenancy';
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { type ID, internal_getRequestContext, parseContext } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { VendureMutationRefusedError } from '../domain/errors';
import { CHANNELS_DELETED_BY } from '../domain/vendure-mutations';
import { OrderOpsApiError } from './error-mapping';

@Injectable()
export class VendureStoreChannelsInterceptor implements NestInterceptor {
  constructor(private readonly stores: PlatformStoreLookup) {}

  async intercept(execution: ExecutionContext, next: CallHandler): Promise<ReturnType<CallHandler['handle']>> {
    const { info } = parseContext(execution);
    const argument = info?.parentType.name === 'Mutation' ? CHANNELS_DELETED_BY[info.fieldName] : undefined;
    if (argument !== undefined) await this.refuseStores(execution, argument);
    return next.handle();
  }

  private async refuseStores(execution: ExecutionContext, argument: string): Promise<void> {
    const ctx = asOperationContext(internal_getRequestContext(parseContext(execution).req, execution));
    const channelIds = [execution.getArgByIndex<Record<string, ID | ID[]>>(1)[argument] ?? []].flat();
    for (const channelId of channelIds) {
      if ((await this.stores.findStoreByChannel(ctx, String(channelId))) === undefined) continue;
      throw new OrderOpsApiError(new VendureMutationRefusedError(ORDER_OPS_ERROR_CODES.VENDURE_STORE_DELETE_REFUSED));
    }
  }
}
