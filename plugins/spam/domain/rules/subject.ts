import { deviceOfUserAgent, type PublicOrderDraft, trafficSourceOf } from '@cod/shared';
import type { RuleVelocity } from './velocity-windows';

const MS_PER_SECOND = 1000;

/**
 * The facts a rule weighs for one submit (D4603). A fact that is unknown is `null`, and a condition on it never
 * matches, whatever its op (D4610 a).
 */
export interface RuleSubject {
  readonly name: string;
  readonly address: string | null;
  readonly phoneE164: string;
  readonly wilayaCode: number;
  /** The units of every line together. */
  readonly quantity: number;
  readonly delivery: 'home' | 'desk';
  /** The traffic source (`source-data.json`); `direct` when the storefront captured no attribution. */
  readonly source: string;
  /**
   * Seconds from the first input to the submit; 0 when the form saw no input (the storefront sends 0, D4611), so a
   * fast-fill rule matches a scripted submit. Unknown only for a submit that carries no timing (a past order).
   */
  readonly fillSeconds: number | null;
  /** The in-app browser of the user agent (`browser` for none); unknown without a user agent or with an empty one. */
  readonly app: string | null;
  /** The device's counts per window; unknown when velocity is unavailable (fail open, never 0). */
  readonly velocity: RuleVelocity | null;
}

/** The {@link RuleSubject} of `draft`, with the device's `velocity` (null when unavailable). */
export function ruleSubjectOf(draft: PublicOrderDraft, velocity: RuleVelocity | null): RuleSubject {
  const { orderClient, userAgent } = draft;
  return {
    name: orderClient.name,
    address: orderClient.address ?? null,
    phoneE164: orderClient.phone,
    wilayaCode: Number(orderClient.provinceCode),
    quantity: draft.orderItems.reduce((sum, { quantity }) => sum + quantity, 0),
    delivery: draft.stopdesk ? 'desk' : 'home',
    source: trafficSourceOf(draft.attribution),
    fillSeconds: draft.formMs / MS_PER_SECOND,
    app: userAgent === undefined || userAgent === '' ? null : deviceOfUserAgent(userAgent).inApp,
    velocity,
  };
}
