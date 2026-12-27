import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { Modal, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { isolateLtr, RETURN_ROUTES, type ReturnRow } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { toast } from '@vendure/dashboard';
import { type ReactNode, useState } from 'react';
import { useIsShown } from '../hooks/use-is-shown';
import { errorMessageIdOf } from '../model/errors';
import { numberOf } from '../model/split';
import { routeOf, useReturnsWrite } from '../queries';

interface CancelReturnProps {
  readonly scope: StoreScope | null;
  readonly row: ReturnRow;
  readonly onCancelled: () => void;
}

/** Cancels the return once; either way the outcome is a toast, also after browser Back removed the dialog. */
function useCancelReturn({ scope, row, onCancelled }: CancelReturnProps, onRefused: () => void) {
  const { i18n } = useLingui();
  const write = useReturnsWrite(scope);
  const isShown = useIsShown();
  const done = (): void => {
    toast.success(i18n._('returns.cancelled'));
    if (isShown.current) onCancelled();
  };
  const failed = (error: unknown): void => {
    toast.error(i18n._(errorMessageIdOf(error)));
    onRefused();
  };
  const cancel = (): void => {
    void write.mutateAsync({ path: routeOf(RETURN_ROUTES.cancel, row.id) }).then(done, failed);
  };
  return { cancel, pending: write.isPending };
}

/** "Cancel this return" and its confirmation; the server says whether it still can be. */
export function CancelReturn(props: CancelReturnProps): ReactNode {
  const { i18n } = useLingui();
  const [isAsking, setIsAsking] = useState(false);
  const close = () => {
    setIsAsking(false);
  };
  const { cancel, pending } = useCancelReturn(props, close);
  return (
    <>
      <TapButton
        variant="outline"
        className="text-destructive justify-self-start"
        onClick={() => {
          setIsAsking(true);
        }}
      >
        {i18n._('returns.cancel-return')}
      </TapButton>
      {isAsking && (
        <Modal
          scannerSafe
          title={i18n._('returns.cancel-title', { number: isolateLtr(numberOf(props.row)) })}
          description={i18n._('returns.cancel-body')}
          closeLabel={i18n._('returns.cancel-keep')}
          submit={{ label: i18n._('returns.cancel-confirm'), destructive: true, pending, onSubmit: cancel }}
          onClose={close}
        />
      )}
    </>
  );
}
