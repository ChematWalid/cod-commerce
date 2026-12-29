import { PackOptionsReader } from '@cod/plugin-catalog';
import { Injectable } from '@nestjs/common';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PackOptionsPort, PacksByVariant } from '../domain/ports/pack-options.port';
import type { StoreScope } from '../domain/store-scope';
import { toRequestContext } from './request-scope';

@Injectable()
export class CatalogPackOptions implements PackOptionsPort {
  constructor(private readonly reader: PackOptionsReader) {}

  of(ctx: OperationContext, scope: StoreScope, variantIds: readonly string[]): Promise<PacksByVariant> {
    return this.reader.of(toRequestContext(ctx), scope, variantIds);
  }
}
