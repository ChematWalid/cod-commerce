import { Logger } from '@vendure/core';
import type { CredentialCheckResult, CredentialCheckSignals } from '../application/credential-check';

const LOG_CONTEXT = 'Carriers';

/** The credential checks as JSON log lines: ids and codes only. */
export const credentialCheckSignals: CredentialCheckSignals = {
  credentialsChecked: (result: CredentialCheckResult) => {
    const line = JSON.stringify({ event: 'carriers.account.credentials_checked', ...result });
    if (result.outcome === 'accepted') Logger.info(line, LOG_CONTEXT);
    else Logger.warn(line, LOG_CONTEXT);
  },
};
