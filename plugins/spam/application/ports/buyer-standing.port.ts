import type { TenantScope } from '@cod/shared';

/** The buyer of a submit as the business lists name it: the phone (E.164) and the device key (D4516). */
export interface SpamBuyer {
  readonly phoneE164: string;
  readonly deviceKey: string;
}

/**
 * Where a buyer stands with the business (D4504, D4506, D4518): `blocked` when the phone or device is on the block
 * list, even one also allowed or trusted; else `allowed` when the phone is a never-hold number or the device a trusted
 * one; else `none`.
 */
export type BuyerStanding = 'allowed' | 'blocked' | 'none';

/** Reads the business-wide allow, trust and block lists. */
export interface BuyerStandingPort {
  /** Where `buyer` stands with the scope's business; another business's lists are never read. */
  standingOf(scope: TenantScope, buyer: SpamBuyer): Promise<BuyerStanding>;
}

/** Injection token of the {@link BuyerStandingPort}. */
export const BUYER_STANDING: unique symbol = Symbol('BuyerStandingPort');
