import type { SpamBlockReason } from '@cod/shared';

/** What a block refuses, business-wide (D4506): a phone in E.164 or a device key. */
export interface BlockTarget {
  readonly kind: 'phone' | 'device';
  readonly value: string;
}

/** A row of the business block list. */
export interface SpamBlockRow extends BlockTarget {
  readonly id: string;
  readonly reason: SpamBlockReason;
  readonly createdAt: Date;
}

/** The target a ban or unban body names: its phone (already E.164) or its device key; the schema makes it one. */
export function blockTargetOf(body: { readonly phone?: string; readonly deviceKey?: string }): BlockTarget {
  return body.phone === undefined
    ? { kind: 'device', value: body.deviceKey ?? '' }
    : { kind: 'phone', value: body.phone };
}
