import { OrderIntakePlugin, SpamGateRegistry } from '@cod/plugin-order-intake';
import { PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject, type OnModuleInit } from '@nestjs/common';
import { PluginCommonModule, VendurePlugin } from '@vendure/core';
import { BUYER_STANDING, type BuyerStandingPort } from './application/ports/buyer-standing.port';
import { DEVICE_VELOCITY, type DeviceVelocityPort } from './application/ports/device-velocity.port';
import { SPAM_LEVEL, type SpamLevelPort } from './application/ports/spam-level.port';
import { SPAM_GATE_RULES, type SpamRulesPort } from './application/ports/spam-rules.port';
import { BuyerBanService } from './application/buyer-ban.service';
import { SpamEvaluator } from './application/spam-evaluator';
import { BansController } from './api/bans.controller';
import { HeldOrdersController } from './api/held-orders.controller';
import { SpamCallers } from './api/spam-callers';
import { SpamListsController } from './api/spam-lists.controller';
import { SpamRulesController } from './api/spam-rules.controller';
import { SpamSettingsController } from './api/spam-settings.controller';
import { TypeOrmBuyerStanding } from './infrastructure/buyer-standing.repository';
import { SPAM_OPTIONS, type SpamPluginOptions } from './infrastructure/plugin-options';
import { SPAM_ENTITIES } from './infrastructure/spam-entities';
import { SpamGateAdapter } from './infrastructure/spam-gate.adapter';
import { OtelSpamSignals, spamSignals } from './infrastructure/spam-signals';
import { configureDailySummary } from './infrastructure/daily-summary.task';
import { SPAM_REVIEW_PROVIDERS } from './infrastructure/spam-review.providers';
import { SPAM_RULES_PROVIDERS } from './infrastructure/spam-rules.providers';
import { SPAM_SUMMARY_PROVIDERS } from './infrastructure/spam-summary.providers';
import { TypeOrmSpamLevel } from './infrastructure/spam-level.repository';
import { ValkeyDeviceVelocity } from './infrastructure/valkey-device-velocity';
import { IoredisVelocityValkey, VELOCITY_VALKEY, type VelocityValkey } from './infrastructure/velocity-valkey';

/**
 * Spam protection (P4.S5): the per-store protection level, the business block list, trusted devices and never-hold
 * numbers (D4505, D4506), each store's rules (D4600, D4603), and each device's velocity on Valkey (D4503, D4604). Its evaluator answers order-intake's
 * spam gate, registered in intake's `SpamGateRegistry` at module init (D4501); holds stay in order-intake's
 * `intake_hold` (D4500) and are reviewed through its `HoldReview` by the REST API here. This module only wires the
 * layers.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformOutboxPlugin, OrderIntakePlugin, RateLimitPlugin],
  entities: SPAM_ENTITIES,
  providers: [
    { provide: SPAM_OPTIONS, useFactory: (): SpamPluginOptions => SpamPlugin.requireOptions() },
    { provide: OtelSpamSignals, useValue: spamSignals },
    { provide: VELOCITY_VALKEY, useClass: IoredisVelocityValkey },
    {
      provide: DEVICE_VELOCITY,
      useFactory: (valkey: VelocityValkey, options: SpamPluginOptions, signals: OtelSpamSignals) =>
        new ValkeyDeviceVelocity(valkey, options.appEnv, options.memberKey, signals),
      inject: [VELOCITY_VALKEY, SPAM_OPTIONS, OtelSpamSignals],
    },
    { provide: BUYER_STANDING, useClass: TypeOrmBuyerStanding },
    { provide: SPAM_LEVEL, useClass: TypeOrmSpamLevel },
    {
      provide: SpamGateAdapter,
      useFactory: (
        standing: BuyerStandingPort,
        settings: SpamLevelPort,
        velocity: DeviceVelocityPort,
        rules: SpamRulesPort,
      ) =>
        new SpamGateAdapter(
          new SpamEvaluator({ standing, settings, velocity, rules, signals: spamSignals }),
          spamSignals,
        ),
      inject: [BUYER_STANDING, SPAM_LEVEL, DEVICE_VELOCITY, SPAM_GATE_RULES],
    },
    ...SPAM_REVIEW_PROVIDERS,
    ...SPAM_RULES_PROVIDERS,
    ...SPAM_SUMMARY_PROVIDERS,
    SpamCallers,
  ],
  // The ban surface customers reads (D4704).
  exports: [BuyerBanService],
  controllers: [HeldOrdersController, SpamSettingsController, SpamListsController, BansController, SpamRulesController],
  configuration: configureDailySummary,
  dashboard: './dashboard/index.tsx',
  compatibility: '^3.8.0',
})
export class SpamPlugin implements OnModuleInit {
  static options: SpamPluginOptions | undefined;

  constructor(
    @Inject(SpamGateRegistry) private readonly gates: SpamGateRegistry,
    @Inject(SpamGateAdapter) private readonly gate: SpamGateAdapter,
  ) {}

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

  /** Makes the evaluator the gate every storefront submit asks (D4501). */
  onModuleInit(): void {
    this.gates.register(this.gate);
  }
}
