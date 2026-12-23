import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { ReturnRecordItemEntity } from './infrastructure/return-record-item.entity';
import { ReturnRecordLineEntity } from './infrastructure/return-record-line.entity';
import { ReturnRecordEntity } from './infrastructure/return-record.entity';

/** Returns and exchanges (P5.S3). This module only wires the layers. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: [ReturnRecordEntity, ReturnRecordItemEntity, ReturnRecordLineEntity],
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class with no members of its own yet.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class ReturnsPlugin {}
