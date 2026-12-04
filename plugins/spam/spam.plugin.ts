import { TenancyPlugin } from '@cod/plugin-tenancy';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { DEVICE_VELOCITY } from './application/ports/device-velocity.port';
import { SPAM_OPTIONS, type SpamPluginOptions } from './infrastructure/plugin-options';
import { SPAM_ENTITIES } from './infrastructure/spam-entities';
import { ValkeyDeviceVelocity } from './infrastructure/valkey-device-velocity';
import { IoredisVelocityValkey, VELOCITY_VALKEY, type VelocityValkey } from './infrastructure/velocity-valkey';

/**
 * Spam protection (P4.S5): the per-store protection level, the business block list, trusted devices and never-hold
 * numbers (D4505, D4506), and each device's 24 h velocity on Valkey (D4503). Holds stay in order-intake's
 * `intake_hold` (D4500). This module only wires the layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin],
  entities: SPAM_ENTITIES,
  providers: [
    { provide: SPAM_OPTIONS, useFactory: (): SpamPluginOptions => SpamPlugin.requireOptions() },
    { provide: VELOCITY_VALKEY, useClass: IoredisVelocityValkey },
    {
      provide: DEVICE_VELOCITY,
      useFactory: (valkey: VelocityValkey, options: SpamPluginOptions) =>
        new ValkeyDeviceVelocity(valkey, options.appEnv),
      inject: [VELOCITY_VALKEY, SPAM_OPTIONS],
    },
  ],
  compatibility: '^3.8.0',
})
// A Vendure plugin is a decorated class; `init` keeps its options where the providers read them.
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class SpamPlugin {
  static options: SpamPluginOptions | undefined;

  /** Registers the plugin with its options. */
  static init(options: SpamPluginOptions): typeof SpamPlugin {
    SpamPlugin.options = options;
    return SpamPlugin;
  }

  /** The options `init` was given. @throws when the plugin was registered without `init`. */
  static requireOptions(): SpamPluginOptions {
    if (SpamPlugin.options === undefined) {
      throw new Error('SpamPlugin is registered without options: use SpamPlugin.init(...)');
    }
    return SpamPlugin.options;
  }
}
