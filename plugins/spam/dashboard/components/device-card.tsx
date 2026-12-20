import { LtrRun } from '@cod/plugin-merchant-shell/shell-api';
import { type HeldDevice, type HeldDeviceView, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, useLocalFormat } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { deviceLabelOf } from '../model/held-view';

/** "Windows · Chrome · Computer", with the in-app browser when there is one. */
function DeviceName({ device, headingId }: { readonly device: HeldDevice | null; readonly headingId: string }) {
  const { i18n } = useLingui();
  if (device === null) return <h3 id={headingId}>{i18n._('spam.device-unknown')}</h3>;
  const label = deviceLabelOf(device);
  const parts = [label.os, label.browser].filter((part) => part !== null);
  return (
    <h3 id={headingId} className="font-medium">
      {parts.length > 0 && <LtrRun>{parts.join(' · ')}</LtrRun>}
      {parts.length > 0 && ' · '}
      {i18n._(label.typeMessageId)}
      {label.inApp !== null && (
        <span className="text-muted-foreground text-sm capitalize">
          {' '}
          {i18n._('spam.device-in-app', { app: label.inApp })}
        </span>
      )}
    </h3>
  );
}

interface DeviceCardProps {
  readonly view: HeldDeviceView;
  readonly canManage: boolean;
  readonly busy: boolean;
  readonly onShowOrders: (deviceKey: string) => void;
  readonly onBlock: (view: HeldDeviceView) => void;
}

/** The device's held count and 24 h counts, then its last order. */
function DeviceFacts({ view }: { readonly view: HeldDeviceView }): ReactNode {
  const { i18n } = useLingui();
  const { formatDate } = useLocalFormat();
  const { device, createdAt } = view.latest;
  const held = view.heldCount;
  return (
    <>
      <p className="text-muted-foreground text-sm">
        {device === null
          ? i18n._('spam.device-held', { held })
          : i18n._('spam.device-facts', {
              held: isolateLtr(held),
              orders: isolateLtr(device.submissions24h),
              numbers: isolateLtr(device.phones24h),
              wilayas: isolateLtr(device.wilayas24h),
            })}
      </p>
      <p className="text-sm">
        {i18n._('spam.device-last-order')} <bdi>{view.latest.customer.name}</bdi>
        {' · '}
        <bdi>
          <time dateTime={createdAt} className="text-muted-foreground">
            {formatDate(createdAt, { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        </bdi>
      </p>
    </>
  );
}

/** Show orders, and for managers Discard N and block device. */
function DeviceActions({ view, canManage, busy, onShowOrders, onBlock }: DeviceCardProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          onShowOrders(view.deviceKey);
        }}
      >
        {i18n._('spam.device-show-orders')}
      </Button>
      {canManage && (
        <Button
          size="sm"
          variant="outline"
          className="text-destructive"
          disabled={busy}
          onClick={() => {
            onBlock(view);
          }}
        >
          {i18n._('spam.device-discard-block', { count: view.heldCount })}
        </Button>
      )}
    </div>
  );
}

/** One device of the By-device view: what it is, its 24 h counts, its last order and what to do about it. */
export function DeviceCard(props: DeviceCardProps): ReactNode {
  const headingId = useId();
  return (
    <article aria-labelledby={headingId} className="bg-card grid gap-3 rounded-lg border p-4">
      <DeviceName device={props.view.latest.device} headingId={headingId} />
      <DeviceFacts view={props.view} />
      <DeviceActions {...props} />
    </article>
  );
}
