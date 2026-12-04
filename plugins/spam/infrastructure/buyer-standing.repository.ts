import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { BuyerStanding, BuyerStandingPort, SpamBuyer } from '../application/ports/buyer-standing.port';
import { AllowedPhoneEntity } from './allowed-phone.entity';
import { SpamBlockEntity } from './spam-block.entity';
import { TrustedDeviceEntity } from './trusted-device.entity';

/**
 * {@link BuyerStandingPort} over the business-wide lists through `TenantRepository` (ADR 0002): every read names the
 * scope's business, so one business's lists never touch another's buyers (D4506).
 */
@Injectable()
export class TypeOrmBuyerStanding implements BuyerStandingPort {
  private readonly allowed: TenantRepository<AllowedPhoneEntity>;
  private readonly trusted: TenantRepository<TrustedDeviceEntity>;
  private readonly blocks: TenantRepository<SpamBlockEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.allowed = repositories.for(AllowedPhoneEntity);
    this.trusted = repositories.for(TrustedDeviceEntity);
    this.blocks = repositories.for(SpamBlockEntity);
  }

  /** A block wins over an allowed number or trusted device (D4518): a blocked device cannot type an allowed phone. */
  async standingOf(scope: TenantScope, { phoneE164, deviceKey }: SpamBuyer): Promise<BuyerStanding> {
    const blocked = await this.blocks.find(scope, {
      where: [
        { kind: 'phone', value: phoneE164 },
        { kind: 'device', value: deviceKey },
      ],
      take: 1,
    });
    if (blocked.length > 0) return 'blocked';
    const [allowed, trusted] = await Promise.all([
      this.allowed.count(scope, { phoneE164 }),
      this.trusted.count(scope, { deviceKey }),
    ]);
    return allowed + trusted > 0 ? 'allowed' : 'none';
  }
}
