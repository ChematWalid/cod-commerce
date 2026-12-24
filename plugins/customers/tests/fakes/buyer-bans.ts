import type { SpamBlockReason, TenantScope } from '@cod/shared';
import type { BuyerBanPort } from '../../application/ports/customer-projection.port';
import type { OrderCancellerPort } from '../../application/ports/customers-api.port';
import type { BanAuthority } from '../../domain/customer-reach';
import type { PhoneStanding } from '../../domain/customer-row';

/** Spam's rule for a phone ban, as its facade applies it: manage and view-phone on every store of the business. */
const mayBan = (authority: BanAuthority): boolean =>
  authority.businessStores.length > 0 &&
  [authority.manage, authority.viewPhone].every((granted) =>
    authority.businessStores.every((store) => granted.includes(store)),
  );

/** Spam's ban facade over an in-memory block list keyed by business and phone. */
export function buyerBansFake(): BuyerBanPort & { readonly standings: Map<string, PhoneStanding> } {
  const standings = new Map<string, PhoneStanding>();
  const keyOf = (scope: TenantScope, phone: string) => `${scope.businessId}:${phone}`;
  const refuse = (authority: BanAuthority): void => {
    if (!mayBan(authority)) throw new Error('spam refused the ban');
  };
  return {
    standings,
    mayBan,
    standingOf: (scope, phone) => Promise.resolve(standings.get(keyOf(scope, phone)) ?? null),
    ban(scope, authority, phone, reason: SpamBlockReason) {
      refuse(authority);
      const created = !standings.has(keyOf(scope, phone));
      if (created) standings.set(keyOf(scope, phone), { reason, since: new Date() });
      return Promise.resolve({ created });
    },
    unban(scope, authority, phone) {
      refuse(authority);
      return Promise.resolve(standings.delete(keyOf(scope, phone)));
    },
  };
}

/** Order-ops' canceller: the stores `cancelStoresOf` answers, and every order it was asked to cancel. */
export function cancellerFake(
  stores: () => readonly string[] = () => [],
): OrderCancellerPort & { cancelled: string[] } {
  const cancelled: string[] = [];
  return {
    cancelled,
    cancelStoresOf: () => Promise.resolve(stores()),
    cancelPolicyOf: () => Promise.resolve({ reasonRequired: false, cancelReasons: [] }),
    check: () => Promise.resolve(),
    cancelForBlock(_scope, id) {
      cancelled.push(id);
      return Promise.resolve();
    },
  };
}
