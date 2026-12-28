import { isDeepStrictEqual } from 'node:util';
import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { GlobalSettingsService, internal_getRequestContext, parseContext } from '@vendure/core';
import { ORDER_OPS_ERROR_CODES } from '../domain/constants';
import { VendureMutationRefusedError } from '../domain/errors';
import { type FieldValues, GUARDED_VENDURE_FIELDS, type GuardedFields } from '../domain/vendure-mutations';
import { OrderOpsApiError } from './error-mapping';

const NOTHING: FieldValues = {};

const inputsOf = (execution: ExecutionContext): FieldValues[] =>
  [execution.getArgByIndex<{ readonly input: FieldValues | FieldValues[] }>(1).input].flat();

const sets = (input: FieldValues, field: string, harmless: FieldValues): boolean =>
  input[field] !== undefined && !(field in harmless && isDeepStrictEqual(input[field], harmless[field]));

@Injectable()
export class VendureStockFieldsInterceptor implements NestInterceptor {
  constructor(private readonly settings: GlobalSettingsService) {}

  async intercept(execution: ExecutionContext, next: CallHandler): Promise<ReturnType<CallHandler['handle']>> {
    const { info } = parseContext(execution);
    const guarded = info?.parentType.name === 'Mutation' ? GUARDED_VENDURE_FIELDS[info.fieldName] : undefined;
    if (guarded !== undefined) await this.refuseChanges(execution, guarded);
    return next.handle();
  }

  private async refuseChanges(execution: ExecutionContext, guarded: GuardedFields): Promise<void> {
    const harmless = await this.harmlessValues(execution, guarded);
    if (!inputsOf(execution).some((input) => guarded.fields.some((field) => sets(input, field, harmless)))) return;
    throw new OrderOpsApiError(new VendureMutationRefusedError(ORDER_OPS_ERROR_CODES.VENDURE_STOCK_REFUSED));
  }

  private async harmlessValues(execution: ExecutionContext, { harmless }: GuardedFields): Promise<FieldValues> {
    if (harmless !== 'as-stored') return harmless ?? NOTHING;
    const ctx = internal_getRequestContext(parseContext(execution).req, execution);
    return Object.fromEntries(Object.entries(await this.settings.getSettings(ctx)));
  }
}
