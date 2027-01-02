import { Modal, type StoreScope, TextField, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, type RefObject, useRef, useState } from 'react';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { fillBodyOf, firstPriceOf, itemToFill, type UnpricedItem } from '../model/buy-prices';
import { Problem } from './atoms';
import { Gap } from './buy-prices-list';

interface FillPriceDialogProps {
  readonly scope: StoreScope | null;
  readonly opened: UnpricedItem;
  readonly listed: UnpricedItem | undefined;
  readonly list: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}

function useFilledPrice({ scope, opened, listed, onClose }: FillPriceDialogProps) {
  const keyOf = useRequestKey();
  const [shown, setShown] = useState(opened);
  const [typed, setTyped] = useState(() => firstPriceOf(opened));
  const [isAsked, setIsAsked] = useState(false);
  const isFilled = useRef(false);
  const { save, isSaving, error } = useItemWrite(scope, 'inventory.price-filled', () => {
    isFilled.current = true;
    onClose();
  });
  const item = itemToFill({ shown, listed }, error);
  const body = item === undefined ? null : fillBodyOf(typed, item);
  const submit = (): void => {
    setIsAsked(true);
    if (item === undefined || body === null) return;
    setShown(item);
    save({ path: INVENTORY_ROUTES.fillOrderCosts, body, idempotencyKey: keyOf(body) });
  };
  return { item, typed, setTyped, hasProblem: isAsked && body === null, submit, isSaving, error, isFilled };
}

interface PriceFieldProps {
  readonly typed: string;
  readonly hasProblem: boolean;
  readonly onType: (typed: string) => void;
}

function PriceField({ typed, hasProblem, onType }: PriceFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      label={i18n._('inventory.price')}
      hint={i18n._('inventory.fill-hint')}
      errorId={hasProblem ? 'inventory.price-invalid' : undefined}
      inputMode="numeric"
      autoComplete="off"
      dir="ltr"
      className="min-h-11"
      value={typed}
      onChange={(event) => {
        onType(event.target.value);
      }}
    />
  );
}

export function FillPriceDialog(props: FillPriceDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { opened, listed, list, onClose } = props;
  const { item, typed, setTyped, hasProblem, submit, isSaving, error, isFilled } = useFilledPrice(props);
  const isRowLeaving = (): boolean => isFilled.current || listed === undefined;
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.fill-title', { name: isolateName(opened.name) })}
      description={
        item === undefined ? <span role="alert">{i18n._('inventory.fill-gone')}</span> : i18n._('inventory.fill-body')
      }
      closeLabel={i18n._(item === undefined ? 'inventory.close' : 'inventory.cancel')}
      {...(item !== undefined && {
        submit: { label: i18n._('inventory.fill-save'), pending: isSaving, onSubmit: submit },
      })}
      finalFocus={() => (isRowLeaving() ? (list.current ?? true) : true)}
      onClose={onClose}
    >
      {item !== undefined && (
        <div className="grid gap-4">
          <div role="status" className="text-sm font-medium">
            <Gap item={item} />
          </div>
          <PriceField typed={typed} hasProblem={hasProblem} onType={setTyped} />
          <Problem error={error} />
        </div>
      )}
    </Modal>
  );
}
