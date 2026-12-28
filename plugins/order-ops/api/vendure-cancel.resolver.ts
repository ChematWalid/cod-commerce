import { Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Permission } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { OrderMoveRefusedError } from '../domain/errors';
import { OrderOpsApiError } from './error-mapping';

@Resolver()
export class VendureCancelResolver {
  @Mutation()
  @Allow(Permission.Authenticated)
  cancelOrder(): never {
    throw new OrderOpsApiError(new OrderMoveRefusedError(ORDER_OPS_ERROR_CODES.VENDURE_CANCEL_REFUSED));
  }
}
