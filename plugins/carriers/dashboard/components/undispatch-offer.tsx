import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import {
  Button,
  DetailPageButton,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@vendure/dashboard';
import type { ReactNode } from 'react';
import { CANCEL_QUESTION_TEST_ID } from '../constants';
import { useCanUndispatch } from '../dispatch-queries';
import { LoadingRows } from './states';

interface UndispatchOfferProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly onClose: () => void;
}

export function UndispatchOffer({ scope, orderId, onClose }: UndispatchOfferProps): ReactNode {
  const { i18n } = useLingui();
  const { data: canUndispatch = false, isPending } = useCanUndispatch(scope, orderId);
  const nextId = canUndispatch ? 'carriers.cancel-shipped-take-back' : 'carriers.cancel-shipped-returns';
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent data-testid={CANCEL_QUESTION_TEST_ID}>
        <DialogHeader>
          <DialogTitle>{i18n._('carriers.cancel-shipped-title')}</DialogTitle>
          <DialogDescription>{i18n._('carriers.cancel-shipped-body')}</DialogDescription>
        </DialogHeader>
        {isPending ? <LoadingRows /> : <p className="text-sm">{i18n._(nextId)}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {i18n._('carriers.dispatch-close')}
          </Button>
          {canUndispatch && (
            <DetailPageButton
              href="/tracking"
              search={{ orderId }}
              label={i18n._('carriers.cancel-shipped-open')}
              className="min-h-11 rtl:[&_svg]:rotate-180"
            />
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
