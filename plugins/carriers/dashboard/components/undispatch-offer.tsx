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
import { isForbidden } from '../model/errors';
import { LoadError, LoadingRows } from './states';

interface UndispatchOfferProps {
  readonly scope: StoreScope | null;
  readonly orderId: string;
  readonly onClose: () => void;
}

type Offer = ReturnType<typeof useCanUndispatch>;

const nextStepIdOf = ({ data, error }: Offer): string => {
  if (isForbidden(error)) return 'carriers.cancel-shipped-unknown';
  return data === true ? 'carriers.cancel-shipped-take-back' : 'carriers.cancel-shipped-returns';
};

function NextStep({ offer }: { readonly offer: Offer }): ReactNode {
  const { i18n } = useLingui();
  if (offer.isPending) return <LoadingRows />;
  if (offer.isError && !isForbidden(offer.error)) {
    return <LoadError error={offer.error} onRetry={() => void offer.refetch()} />;
  }
  return <p className="text-sm">{i18n._(nextStepIdOf(offer))}</p>;
}

export function UndispatchOffer({ scope, orderId, onClose }: UndispatchOfferProps): ReactNode {
  const { i18n } = useLingui();
  const offer = useCanUndispatch(scope, orderId);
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
        <NextStep offer={offer} />
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {i18n._('carriers.dispatch-close')}
          </Button>
          {offer.data === true && (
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
