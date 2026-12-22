export const RESOLUTION_TIERS = ['local', 'valkey', 'db', 'miss'] as const;
export const REFUSAL_REASONS = ['unsigned', 'unknown', 'inactive'] as const;
export const LEASE_EVENTS = ['leased', 'renewed', 'lost', 'failed'] as const;

export type ResolutionTier = (typeof RESOLUTION_TIERS)[number];
export type StoreRefusalReason = (typeof REFUSAL_REASONS)[number];
export type LeaseEvent = (typeof LEASE_EVENTS)[number];

/** What tenancy reports (ADR 0015). No method takes a host, a store or a business. */
export interface TenancySignalsPort {
  resolved(tier: ResolutionTier): void;
  /** Times and traces a database host lookup. */
  lookUp<T>(run: () => Promise<T>): Promise<T>;
  leaseEvent(event: LeaseEvent): void;
  invalidationFailed(): void;
}
