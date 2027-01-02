import { FinancePlugin } from '@cod/plugin-finance';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';

/** What a business earned in a range of days, over REST. */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, FinancePlugin],
  compatibility: '^3.8.0',
})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
export class ProfitPlugin {}
