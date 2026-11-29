import { createHash } from 'node:crypto';
import { type Customer, CustomerService, isGraphQlErrorResult, type RequestContext } from '@vendure/core';
import { GUEST_EMAIL_DOMAIN, GUEST_EMAIL_HASH_LENGTH } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';

/** Who receives a COD parcel, as the guest customer carries it. The phone is E.164 (D3304). */
export interface GuestCustomerClient {
  readonly name: string;
  readonly phoneE164: string;
}

/**
 * The email of a business's guest customer for one phone (D3408): a hash prefix of the phone, so the phone never
 * appears in it, scoped by the business, so one phone gets one customer per business and never a shared one (spike B).
 */
export function guestCustomerEmail(phoneE164: string, businessId: string): string {
  const digest = createHash('sha256').update(phoneE164).digest('hex').slice(0, GUEST_EMAIL_HASH_LENGTH);
  return `${digest}.${businessId}@${GUEST_EMAIL_DOMAIN}`;
}

/**
 * The business's guest customer for the buyer's phone, created on the first order and updated with the latest name
 * after (ADR 0009 §7). Runs in `ctx`'s transaction and channel.
 */
export async function ensureGuestCustomer(
  customers: CustomerService,
  ctx: RequestContext,
  businessId: string,
  client: GuestCustomerClient,
): Promise<Customer> {
  const customer = await customers.createOrUpdate(ctx, {
    emailAddress: guestCustomerEmail(client.phoneE164, businessId),
    firstName: client.name,
    lastName: '',
    phoneNumber: client.phoneE164,
  });
  if (isGraphQlErrorResult(customer)) throw new OrderBuildRefusedError('ensureGuest', customer.message);
  return customer;
}
