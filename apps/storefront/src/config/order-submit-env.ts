import { isLocalAppEnv } from './delivery-env';

/**
 * Where `/api/store/orders` sends a draft (D3309): `live` relays it to the api's order intake (P3.S4), `mock` answers
 * it in the storefront and persists nothing. A deployed mock would drop real orders, so it is refused outside
 * development and test, at boot and again by the handler.
 */
export const ORDER_SUBMIT_MODES = ['mock', 'live'] as const;

/** One of the {@link ORDER_SUBMIT_MODES}. */
export type OrderSubmitMode = (typeof ORDER_SUBMIT_MODES)[number];

/** `ORDER_SUBMIT_MODE` is invalid for this environment; the message names the rule, never the value. */
export class OrderSubmitModeError extends Error {
  override readonly name = 'OrderSubmitModeError';
}

const isMode = (value: string): value is OrderSubmitMode => (ORDER_SUBMIT_MODES as readonly string[]).includes(value);

/** The mode `env` selects, or the issue that refuses it; unset is `mock` locally and `live` elsewhere. */
function modeOf(env: NodeJS.Dict<string>): { mode: OrderSubmitMode; issue?: string } {
  const value = env['ORDER_SUBMIT_MODE']?.trim() ?? '';
  const local = isLocalAppEnv(env);
  if (value === '') return { mode: local ? 'mock' : 'live' };
  if (!isMode(value)) return { mode: 'live', issue: `ORDER_SUBMIT_MODE must be ${ORDER_SUBMIT_MODES.join(' or ')}` };
  if (value === 'mock' && !local) {
    return { mode: 'live', issue: 'ORDER_SUBMIT_MODE=mock is allowed only when APP_ENV is development or test' };
  }
  return { mode: value };
}

/** Every issue of the order submit setting, for the boot check. */
export function orderSubmitEnvIssues(env: NodeJS.Dict<string>): string[] {
  const { issue } = modeOf(env);
  return issue === undefined ? [] : [issue];
}

/**
 * The order submit mode of `env`, checked like the boot check checks it.
 *
 * @throws OrderSubmitModeError for an unknown mode, or `mock` outside development and test
 */
export function readOrderSubmitMode(env: NodeJS.Dict<string>): OrderSubmitMode {
  const { mode, issue } = modeOf(env);
  if (issue !== undefined) throw new OrderSubmitModeError(issue);
  return mode;
}
