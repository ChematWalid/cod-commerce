import type { TenantScope } from '@cod/shared';

/** Says who may use a carrier whose adapter is `experimental` (D5403, D5404). */
export interface ExperimentalGate {
  /** Whether this business may connect a carrier whose API is not confirmed. */
  isOpen(scope: TenantScope): Promise<boolean>;
}
