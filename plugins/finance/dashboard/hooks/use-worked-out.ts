import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import type { CarrierCashView, CarrierHeldView, Words } from '@cod/shared';
import { useState } from 'react';
import type { CollectionFacts, PreviewDraft } from '../model/collection-form';
import { failureOf, heldNowOf } from '../model/errors';
import { useIsRereading, useRefreshFinance } from '../queries';
import { useCollectionPreview } from './use-collection-preview';
import { useHeldOrders } from './use-held-orders';
import { useSave } from './use-save';

function useHeldFigures(carrier: CarrierCashView) {
  const [shown, setShown] = useState<CarrierHeldView>(carrier);
  const [changed, setChanged] = useState<CarrierHeldView | null>(null);
  const refresh = useRefreshFinance();
  const onRefused = (error: unknown): void => {
    const now = heldNowOf(error);
    if (now === undefined) return;
    setShown(now);
    setChanged(now);
    void refresh();
  };
  return { shown, changed, onRefused };
}

interface WorkedOutAsked<D extends PreviewDraft> {
  readonly deliveredBefore?: string;
  readonly draftOf: (facts: CollectionFacts) => D;
  readonly isValid: boolean;
  readonly saved: Words;
  readonly onSaved: () => void;
}

export function useWorkedOut<D extends PreviewDraft>(
  scope: StoreScope | null,
  carrier: CarrierCashView,
  { deliveredBefore, draftOf, isValid, saved, onSaved }: WorkedOutAsked<D>,
) {
  const { carrierAccountId, disputed } = carrier;
  const figures = useHeldFigures(carrier);
  const { shown, changed, onRefused } = figures;
  const held = useHeldOrders(scope, {
    ...{ carrierAccountId, heldKey: shown.heldKey, disputedCount: disputed.orderCount },
    ...(deliveredBefore === undefined ? {} : { deliveredBefore }),
  });
  const draft = draftOf({ ...shown, carrierAccountId, orders: held.orders });
  const { preview, isCurrent } = useCollectionPreview(scope, held.isReady && isValid ? draft : null, onRefused);
  const isRereading = useIsRereading();
  const saving = useSave(scope, { saved, onSaved, onRefused });
  const failure = failureOf(saving.error, preview.isPlaceholderData ? null : preview.error);
  const isWorkingOut = isValid && preview.data === undefined && failure === null && !held.isFailed;
  const retry = (): void => void preview.refetch();
  return {
    ...{ figures, held, draft, saving, failure, retry, isCurrent, isWorkingOut, preview: preview.data },
    isReady: isCurrent && !(changed !== null && isRereading),
  };
}

export type WorkedOut = Omit<ReturnType<typeof useWorkedOut>, 'draft'>;
