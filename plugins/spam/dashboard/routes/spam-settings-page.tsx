import { ACTIVE_STORE_ALIAS, type ShellPageProps, useStoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { AllowedPhoneView, SpamBlockReason, SpamBlockView, TrustedDeviceView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Page, PageBlock, PageLayout, PageTitle } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { AddAllowedPhone } from '../components/add-allowed-phone';
import { ProtectionForm } from '../components/protection-form';
import { RulesBlock } from '../components/rules-block';
import { SpamListBlock } from '../components/spam-list-block';
import { RULES_BLOCK_ID, SETTINGS_PAGE_ID } from '../constants';

/** Why a buyer is blocked, in words. */
const BLOCK_REASON_MESSAGE_IDS: Readonly<Record<SpamBlockReason, string>> = {
  refused_delivery: 'spam.block-reason-refused-delivery',
  fake_orders: 'spam.block-reason-fake-orders',
  abusive: 'spam.block-reason-abusive',
  other: 'spam.block-reason-other',
};

/** Enough of a device key to tell devices apart; the whole key says nothing more to a merchant. */
const DEVICE_KEY_SHOWN = 8;

function useDeviceName(): (deviceKey: string) => string {
  const { i18n } = useLingui();
  return (deviceKey) => i18n._('spam.device-key', { key: deviceKey.slice(0, DEVICE_KEY_SHOWN) });
}

function TrustedDevices(): ReactNode {
  const deviceName = useDeviceName();
  return (
    <SpamListBlock<TrustedDeviceView>
      path="/spam/trusted-devices"
      nameOf={(row) => deviceName(row.deviceKey)}
      messageIds={{
        empty: 'spam.trusted-empty',
        remove: 'spam.trusted-remove',
        confirmTitle: 'spam.trusted-remove-title',
        confirmBody: 'spam.trusted-remove-body',
      }}
    />
  );
}

function AllowedPhones(): ReactNode {
  return (
    <div className="grid gap-4">
      <AddAllowedPhone />
      <SpamListBlock<AllowedPhoneView>
        path="/spam/allowed-phones"
        nameOf={(row) => row.phone}
        messageIds={{
          empty: 'spam.allowed-empty',
          remove: 'spam.allowed-remove',
          confirmTitle: 'spam.allowed-remove-title',
          confirmBody: 'spam.allowed-remove-body',
        }}
      />
    </div>
  );
}

function Blocks(): ReactNode {
  const { i18n } = useLingui();
  const deviceName = useDeviceName();
  return (
    <SpamListBlock<SpamBlockView>
      path="/spam/blocks"
      nameOf={(row) => (row.kind === 'device' ? deviceName(row.value) : row.value)}
      detailOf={(row) => i18n._(BLOCK_REASON_MESSAGE_IDS[row.reason])}
      messageIds={{
        empty: 'spam.blocks-empty',
        remove: 'spam.blocks-unblock',
        confirmTitle: 'spam.blocks-unblock-title',
        confirmBody: 'spam.blocks-unblock-body',
      }}
    />
  );
}

/**
 * Spam protection of the store (the `settings.spam` leaf): its level and daily summary, then the business-wide lists,
 * trusted team devices, numbers never held and blocked devices and numbers (D4505, D4506).
 */
export function SpamSettingsPage({ store }: ShellPageProps): ReactNode {
  const { i18n } = useLingui();
  const scope = useStoreScope(store);
  const block = (id: string, titleId: string, descriptionId: string, children: ReactNode): ReactNode => (
    <PageBlock column="main" blockId={id} title={i18n._(titleId)} description={i18n._(descriptionId)}>
      {children}
    </PageBlock>
  );
  return (
    <Page pageId={SETTINGS_PAGE_ID}>
      <PageTitle>{i18n._('spam.settings-title')}</PageTitle>
      <PageLayout>
        {block(
          'spam-protection',
          'spam.protection-title',
          'spam.protection-description',
          <ProtectionForm scope={scope} />,
        )}
        {block(
          RULES_BLOCK_ID,
          'spam.rules-title',
          'spam.rules-description',
          <RulesBlock scope={scope} storeAlias={store?.id ?? ACTIVE_STORE_ALIAS} />,
        )}
        {block('spam-trusted', 'spam.trusted-title', 'spam.trusted-description', <TrustedDevices />)}
        {block('spam-allowed', 'spam.allowed-title', 'spam.allowed-description', <AllowedPhones />)}
        {block('spam-blocks', 'spam.blocks-title', 'spam.blocks-description', <Blocks />)}
      </PageLayout>
    </Page>
  );
}
