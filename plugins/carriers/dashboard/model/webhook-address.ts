import type { CarrierAccountDetails } from '@cod/shared';

/** Where the carrier sends its status updates for the account; null when it sends none, or the caller may not see it. */
export function webhookAddressOf(
  apiUrl: string,
  { system, webhookKey }: Pick<CarrierAccountDetails, 'system' | 'webhookKey'>,
): string | null {
  return webhookKey === null ? null : `${apiUrl}/webhooks/${system}/${webhookKey}`;
}
