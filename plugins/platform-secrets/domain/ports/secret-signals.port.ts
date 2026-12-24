import type { BusinessId, TenantScope } from '@cod/shared';

export const SECRET_OPERATIONS = ['set', 'replaced', 'deleted'] as const;
export type SecretOperation = (typeof SECRET_OPERATIONS)[number];

/** What the store did, for counters and the audit trail: ids and provider names only. No method throws. */
export interface SecretSignalsPort {
  changed(scope: TenantScope, operation: SecretOperation, secretId: string, provider?: string): void;
  failed(operation: SecretOperation): void;
  unreadable(scope: TenantScope, provider: string, ref: string): void;
  rewrapped(businessId: BusinessId, kid: string): void;
  rewrapFailed(): void;
  /** Data keys off the active KEK when the last scan ended. */
  pending(count: number): void;
}
