import { AllowedPhoneEntity } from './allowed-phone.entity';
import { SpamBlockEntity } from './spam-block.entity';
import { SpamRuleEntity } from './spam-rule.entity';
import { SpamSettingsEntity } from './spam-settings.entity';
import { TrustedDeviceEntity } from './trusted-device.entity';

/** The spam plugin's own tables, every one a `TenantEntity` reached only through `TenantRepository` (ADR 0002). */
export const SPAM_ENTITIES = [
  SpamSettingsEntity,
  SpamBlockEntity,
  TrustedDeviceEntity,
  AllowedPhoneEntity,
  SpamRuleEntity,
];
