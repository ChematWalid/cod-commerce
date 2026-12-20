import type { HeldDevice, HeldOrderView, HoldReason, IntakeHoldReason } from '@cod/shared';

/** Each hold reason in words; the params of a reason (`{distinctDigits}`) fill its placeholders (D4504). */
const REASON_MESSAGE_IDS: Readonly<Record<IntakeHoldReason, string>> = {
  TURNSTILE_FAILED: 'spam.reason-turnstile-failed',
  RATE_LIMIT_DEVICE: 'spam.reason-rate-limit-device',
  RATE_LIMIT_IP: 'spam.reason-rate-limit-ip',
  RATE_LIMIT_STORE: 'spam.reason-rate-limit-store',
  SPOOL_REPRICE_MISMATCH: 'spam.reason-spool-reprice',
  SPOOL_REFUSED: 'spam.reason-spool-refused',
  TEST_ORDER: 'spam.reason-test-order',
  JUNK_PHONE: 'spam.reason-junk-phone',
  DEVICE_VELOCITY: 'spam.reason-device-velocity',
  PHONE_VELOCITY: 'spam.reason-phone-velocity',
  RULE: 'spam.reason-rule',
};

/** A chip of a held submit: its message id and the values its placeholders take. */
export interface ReasonChip {
  readonly code: IntakeHoldReason;
  readonly messageId: string;
  readonly values: Readonly<Record<string, number | string>>;
}

/** First-strong isolate marks: a merchant's rule name in any script keeps its own order inside the sentence. */
const FSI = '⁨';
const PDI = '⁩';

/** A `RULE` chip names its rule; a rule deleted since the hold (an id, no name) says so; an old hold says neither. */
function ruleChipOf(params: HoldReason['params']): Pick<ReasonChip, 'messageId' | 'values'> {
  const ruleName = params?.['ruleName'];
  if (typeof ruleName === 'string')
    return { messageId: 'spam.reason-rule-named', values: { name: `${FSI}${ruleName}${PDI}` } };
  if (params?.['ruleId'] !== undefined) return { messageId: 'spam.reason-rule-deleted', values: {} };
  return { messageId: REASON_MESSAGE_IDS.RULE, values: {} };
}

/** The readable chips of a hold's reasons, in the order the engine gave them. */
export const reasonChipsOf = (reasons: readonly HoldReason[]): ReasonChip[] =>
  reasons.map(({ code, params }) =>
    code === 'RULE'
      ? { code, ...ruleChipOf(params) }
      : { code, messageId: REASON_MESSAGE_IDS[code], values: params ?? {} },
  );

/** How many pieces an order holds: the quantities of its lines added up. */
export const itemCountOf = ({ items }: Pick<HeldOrderView, 'items'>): number =>
  items.reduce((sum, { quantity }) => sum + quantity, 0);

/** The form of a device in words. */
const DEVICE_TYPE_MESSAGE_IDS: Readonly<Record<string, string>> = {
  desktop: 'spam.device-desktop',
  mobile: 'spam.device-mobile',
  tablet: 'spam.device-tablet',
};

/** What the user agent table answers when it does not know (`user-agent-data.json` fallback). */
const UNKNOWN = 'other';
/** The in-app value of a plain browser. */
const PLAIN_BROWSER = 'browser';

/**
 * A device as its card names it, "Windows · Chrome" plus its form ("Computer"): os and browser are product names,
 * shown as served; an unknown one reads as `null`, an in-app browser (Facebook, TikTok) as `inApp`.
 */
export interface DeviceLabel {
  readonly os: string | null;
  readonly browser: string | null;
  readonly inApp: string | null;
  readonly typeMessageId: string;
}

export function deviceLabelOf(device: HeldDevice): DeviceLabel {
  const known = (value: string): string | null => (value === UNKNOWN ? null : value);
  return {
    os: known(device.os),
    browser: known(device.browser),
    inApp: device.inApp === PLAIN_BROWSER ? null : known(device.inApp),
    typeMessageId: DEVICE_TYPE_MESSAGE_IDS[device.deviceType] ?? 'spam.device-unknown',
  };
}
