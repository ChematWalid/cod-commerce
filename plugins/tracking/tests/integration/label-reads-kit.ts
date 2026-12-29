import type { TenantScope } from '@cod/shared';
import type { INestApplication } from '@nestjs/common';
import { LabelReadsAdapter } from '../../infrastructure/labels/label-reads.adapter';

const labelOf = async (app: INestApplication, scope: TenantScope, codOrderId: string) =>
  (await app.get(LabelReadsAdapter).of(scope, [codOrderId])).get(codOrderId)?.label;

/** What the label of the order's parcel says is to be collected. */
export const labelledCollectOf = async (app: INestApplication, scope: TenantScope, codOrderId: string) =>
  (await labelOf(app, scope, codOrderId))?.collect;

export const labelledItemsOf = async (app: INestApplication, scope: TenantScope, codOrderId: string) =>
  (await labelOf(app, scope, codOrderId))?.items;
