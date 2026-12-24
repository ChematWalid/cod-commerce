import { getApiBaseUrl } from '@/vdb/utils/config-utils.js';
import { TextField } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierAccountDetails } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, toast } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { webhookAddressOf } from '../model/webhook-address';

// The stock stylesheet ignores `dir` on an RTL page; an address reads left to right.
const LTR = { direction: 'ltr' } as const;

function Address({ address }: { readonly address: string }): ReactNode {
  const { i18n } = useLingui();
  const copy = (): void => {
    navigator.clipboard.writeText(address).then(
      () => toast.success(i18n._('carriers.webhook-copied')),
      () => toast.error(i18n._('carriers.webhook-copy-failed')),
    );
  };
  return (
    <>
      <TextField
        label={i18n._('carriers.webhook-address')}
        readOnly
        style={LTR}
        value={address}
        onFocus={(event) => {
          event.target.select();
        }}
      />
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={copy}>
        {i18n._('carriers.webhook-copy')}
      </Button>
    </>
  );
}

/**
 * How a merchant subscribes the carrier's status updates: our address and what to do with it. A new account has no
 * address yet, so the form only says where it will be.
 */
export function WebhookSection({ account }: { readonly account: CarrierAccountDetails | null }): ReactNode {
  const { i18n } = useLingui();
  const titleId = useId();
  const address = account === null ? null : webhookAddressOf(getApiBaseUrl(), account);
  if (account !== null && address === null) return null;
  return (
    <section aria-labelledby={titleId} className="grid gap-3 rounded-md border p-3">
      <h3 id={titleId} className="text-sm font-medium">
        {i18n._('carriers.webhook-title')}
      </h3>
      <p className="text-muted-foreground text-sm">
        {i18n._(address === null ? 'carriers.webhook-later' : 'carriers.webhook-steps')}
      </p>
      {address !== null && <Address address={address} />}
    </section>
  );
}
