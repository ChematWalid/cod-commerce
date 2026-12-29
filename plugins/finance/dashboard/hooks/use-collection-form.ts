import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type CarrierCashView, type CarrierHeldView, FINANCE_ROUTES, isolateName } from '@cod/shared';
import { useState } from 'react';
import {
  collectionBodyOf,
  type CollectionForm,
  type Direction,
  directionOf,
  draftOf,
  EMPTY_COLLECTION,
  problemsOf,
} from '../model/collection-form';
import { heldNowOf } from '../model/errors';
import { useRefreshFinance } from '../queries';
import { useCollectionPreview } from './use-collection-preview';
import { useHeldOrders } from './use-held-orders';
import { useHomeWallet } from './use-home-wallet';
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

function useWorkedOut(scope: StoreScope | null, carrier: CarrierCashView, form: CollectionForm) {
  const { carrierAccountId, disputed } = carrier;
  const [direction, setDirection] = useState<Direction | null>(null);
  const figures = useHeldFigures(carrier);
  const held = useHeldOrders(scope, { carrierAccountId, disputedCount: disputed.orderCount });
  const problems = problemsOf(form);
  const draft = draftOf(form, { ...figures.shown, carrierAccountId, orders: held.orders }, direction);
  const isAskable = held.isReady && Object.keys(problems).length === 0;
  const { preview, isCurrent } = useCollectionPreview(scope, isAskable ? draft : null, figures.onRefused);
  const now = directionOf(preview.data);
  if (isCurrent && now !== direction) setDirection(now);
  const error = preview.isPlaceholderData ? null : preview.error;
  const retry = (): void => void preview.refetch();
  return { figures, held, problems, draft, preview: preview.data, isCurrent, error, retry };
}

export function useCollectionForm(scope: StoreScope | null, carrier: CarrierCashView, onClose: () => void) {
  const [form, setForm] = useState(EMPTY_COLLECTION);
  const { draft, isCurrent, ...worked } = useWorkedOut(scope, carrier, form);
  const { preview, figures } = worked;
  const wallet = useHomeWallet(scope, form.walletId);
  const saving = useSave(scope, {
    saved: { id: 'finance.collection-recorded', values: { name: isolateName(carrier.name) } },
    onSaved: onClose,
    onRefused: figures.onRefused,
  });
  const isReady = isCurrent && wallet.isChosen;
  const record = (): void => {
    if (!isReady || preview === undefined) return;
    const body = collectionBodyOf(draft, preview, { walletId: wallet.walletId, note: form.note });
    saving.save({ path: FINANCE_ROUTES.collections, body });
  };
  const change = (patch: Partial<CollectionForm>): void => {
    setForm((last) => ({ ...last, ...patch }));
  };
  const error = saving.error ?? worked.error;
  return {
    ...worked,
    form,
    change,
    wallet,
    isReady,
    isSaving: saving.isSaving,
    record,
    error,
    saveError: saving.error,
  };
}

export type CollectionState = ReturnType<typeof useCollectionForm>;
