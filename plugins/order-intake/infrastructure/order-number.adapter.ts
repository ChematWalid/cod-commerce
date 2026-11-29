import { OrderNumberService } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { OrderNumberPort } from '../domain/ports/intake-effects.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { toRequestContext } from './request-context';

/** {@link OrderNumberPort} over tenancy's per-business sequence (ADR 0009 §6), on the intake transaction. */
@Injectable()
export class TenancyOrderNumbers implements OrderNumberPort {
  constructor(private readonly numbers: OrderNumberService) {}

  next(ctx: OperationContext, businessId: string): Promise<string> {
    return this.numbers.nextOrderNumber(toRequestContext(ctx), toBusinessId(businessId));
  }
}
