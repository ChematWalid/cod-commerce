import { createHash } from 'node:crypto';
import type { CarrierAccountRecord } from './ports/account-store.port';

/**
 * Tells one login of an account from another: any saved credential but a webhook secret raises `credentialsVersion`,
 * and the rest of the login is form values. Only the carrier that got a create can say what became of it, and that is the login's.
 */
export const loginStampOf = ({
  credentialsVersion,
  config,
}: Pick<CarrierAccountRecord, 'credentialsVersion' | 'config'>): string =>
  createHash('sha256')
    .update(JSON.stringify([credentialsVersion, config]))
    .digest('hex');
