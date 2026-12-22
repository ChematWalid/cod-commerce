import {
  SecretNotFoundError,
  SecretUnreadableError,
  TenantSecretService,
  type TenantSecretView,
} from '@cod/plugin-platform-secrets';
import type { CarrierCredentialView, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { CarrierFieldsError } from '../domain/errors';
import type { AccountSecrets } from '../domain/ports/account-secrets.port';
import { CARRIER_SECRET_PROVIDER, secretRefOf, secretRefParts } from '../domain/secret-ref';

const UNREADABLE = Symbol('unreadable credential');

/** {@link AccountSecrets} on the encrypted tenant secrets, one entry per field (D5104); one after the other on a connection. */
@Injectable()
export class TenantAccountSecrets implements AccountSecrets {
  constructor(private readonly secrets: TenantSecretService) {}

  async put(scope: TenantScope, accountId: string, values: Readonly<Record<string, string>>): Promise<void> {
    for (const [key, value] of Object.entries(values)) {
      await this.secrets.put(scope, { provider: CARRIER_SECRET_PROVIDER, ref: secretRefOf(accountId, key), value });
    }
  }

  async states(scope: TenantScope): Promise<Map<string, Record<string, CarrierCredentialView>>> {
    const states = new Map<string, Record<string, CarrierCredentialView>>();
    for (const { ref, last4 } of await this.stored(scope)) {
      const { accountId, fieldKey } = secretRefParts(ref);
      states.set(accountId, { ...states.get(accountId), [fieldKey]: { isSet: true, last4 } });
    }
    return states;
  }

  async reveal(scope: TenantScope, accountId: string, keys?: readonly string[]): Promise<Record<string, string>> {
    const values: Record<string, string> = {};
    const unreadable: string[] = [];
    for (const { ref } of await this.storedOf(scope, accountId)) {
      const { fieldKey } = secretRefParts(ref);
      if (keys?.includes(fieldKey) === false) continue;
      const value = await this.revealOne(scope, ref);
      if (value === UNREADABLE) unreadable.push(fieldKey);
      else if (value !== null) values[fieldKey] = value;
    }
    if (unreadable.length > 0) {
      throw new CarrierFieldsError(unreadable.map((field) => ({ field, problem: 'required' })));
    }
    return values;
  }

  async removeAll(scope: TenantScope, accountId: string): Promise<void> {
    for (const { id } of await this.storedOf(scope, accountId)) await this.secrets.delete(scope, id);
  }

  /** The value, null for one removed since it was listed, or {@link UNREADABLE} (a lost key, altered bytes). */
  private async revealOne(scope: TenantScope, ref: string): Promise<string | null | typeof UNREADABLE> {
    try {
      return await this.secrets.reveal(scope, CARRIER_SECRET_PROVIDER, ref);
    } catch (error: unknown) {
      if (error instanceof SecretNotFoundError) return null;
      // The secret service has logged which one.
      if (error instanceof SecretUnreadableError) return UNREADABLE;
      throw error;
    }
  }

  private async stored(scope: TenantScope): Promise<TenantSecretView[]> {
    return (await this.secrets.list(scope)).filter((secret) => secret.provider === CARRIER_SECRET_PROVIDER);
  }

  private async storedOf(scope: TenantScope, accountId: string): Promise<TenantSecretView[]> {
    return (await this.stored(scope)).filter((secret) => secretRefParts(secret.ref).accountId === accountId);
  }
}
