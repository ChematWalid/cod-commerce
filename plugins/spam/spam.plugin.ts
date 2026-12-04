import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { SPAM_ENTITIES } from './infrastructure/spam-entities';

/**
 * Spam protection (P4.S5): the per-store protection level, the business block list, trusted devices and never-hold
 * numbers (D4505, D4506). Holds stay in order-intake's `intake_hold` (D4500). This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: SPAM_ENTITIES,
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; its body stays empty when its metadata is the whole plugin.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class SpamPlugin {}
