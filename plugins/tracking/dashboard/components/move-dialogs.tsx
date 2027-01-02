import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal, SelectField } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, isParcelEnd, TRACKING_ROUTES, TRACKING_STATUSES } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, type RefObject, useState } from 'react';
import { useFocusOnceEnded } from '../hooks/use-focus-once-ended';
import { STATUS_STYLES } from '../model/statuses';
import { mayHaveSaved } from '../model/errors';
import { useTrackingWrite } from '../queries';

interface MoveDialogProps {
  readonly scope: StoreScope | null;
  readonly id: string;
  readonly number: string;
  readonly onClose: () => void;
}

const BY_HAND = TRACKING_STATUSES.filter((status) => !isParcelEnd(status));

/** Sets the stage of a parcel whose carrier reports none. */
export function StatusDialog({ scope, id, number, onClose }: MoveDialogProps): ReactNode {
  const { i18n } = useLingui();
  const write = useTrackingWrite(scope);
  const closeOnceSent = (_data: unknown, error: unknown) => {
    if (mayHaveSaved(error)) onClose();
  };
  const [status, setStatus] = useState<string>('in-transit');
  return (
    <Modal
      title={i18n._('tracking.update-title')}
      description={i18n._('tracking.parcel-of', { number: isolateLtr(number) })}
      closeLabel={i18n._('tracking.go-back')}
      submit={{
        label: i18n._('tracking.update-save'),
        pending: write.isPending,
        onSubmit: () => {
          const path = TRACKING_ROUTES.parcel.replace(':id', id);
          write.mutate({ path, method: 'PATCH', body: { trackingStatus: status } }, { onSettled: closeOnceSent });
        },
      }}
      onClose={onClose}
    >
      <SelectField
        label={i18n._('tracking.col-status')}
        value={status}
        choices={BY_HAND.map((value) => ({ value, label: i18n._(STATUS_STYLES[value].labelId) }))}
        onChange={setStatus}
      />
    </Modal>
  );
}

const DELIVER = {
  route: TRACKING_ROUTES.deliver,
  title: 'tracking.deliver-title',
  body: 'tracking.deliver-body',
  button: 'tracking.deliver-confirm',
  destructive: false,
} as const;
const RETURN = {
  route: TRACKING_ROUTES.return,
  title: 'tracking.return-title',
  body: 'tracking.return-body',
  button: 'tracking.return-confirm',
  destructive: true,
} as const;

const FINAL = {
  deliver: DELIVER,
  return: RETURN,
  // The carrier will not tell, so the member must ask it first.
  'deliver-login-refused': { ...DELIVER, body: 'tracking.deliver-unheard-body' },
  'return-login-refused': { ...RETURN, body: 'tracking.return-unheard-body' },
  'deliver-account-deleted': { ...DELIVER, body: 'tracking.deliver-account-deleted-body' },
  'return-account-deleted': { ...RETURN, body: 'tracking.return-account-deleted-body' },
  'deliver-parcel-gone': { ...DELIVER, body: 'tracking.deliver-gone-body' },
  'return-parcel-gone': { ...RETURN, body: 'tracking.return-gone-body' },
  'deliver-carrier-silent': { ...DELIVER, body: 'tracking.deliver-silent-body' },
  'return-carrier-silent': { ...RETURN, body: 'tracking.return-silent-body' },
  // The parcel is delivered and its order is not: the same route brings the order there.
  close: {
    route: TRACKING_ROUTES.deliver,
    title: 'tracking.close-title',
    body: 'tracking.close-body',
    button: 'tracking.close-order',
    destructive: false,
  },
} as const;

export type FinalMove = keyof typeof FINAL;

interface FinalMoveDialogProps extends MoveDialogProps {
  readonly move: FinalMove;
  readonly silentDays: number | null;
  readonly heading: RefObject<HTMLElement | null>;
}

export function FinalMoveDialog({
  scope,
  id,
  number,
  silentDays,
  heading,
  onClose,
  move,
}: FinalMoveDialogProps): ReactNode {
  const { i18n } = useLingui();
  const write = useTrackingWrite(scope);
  const { finalFocus, markEnded } = useFocusOnceEnded(heading);
  const closeOnceSent = (_data: unknown, error: unknown) => {
    if (!mayHaveSaved(error)) return;
    markEnded();
    onClose();
  };
  const words = FINAL[move];
  return (
    <Modal
      finalFocus={finalFocus}
      title={i18n._(words.title)}
      description={i18n._(words.body, { number: isolateLtr(number), days: silentDays ?? 0 })}
      closeLabel={i18n._('tracking.go-back')}
      submit={{
        label: i18n._(words.button),
        destructive: words.destructive,
        pending: write.isPending,
        onSubmit: () => {
          write.mutate({ path: words.route.replace(':id', id), method: 'POST' }, { onSettled: closeOnceSent });
        },
      }}
      onClose={onClose}
    />
  );
}
