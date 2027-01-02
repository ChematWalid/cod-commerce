import { ErrorText, Modal, SelectField, TextField, useRequestKey } from '@cod/plugin-merchant-shell/shell-api';
import { INVENTORY_ROUTES, isolateName, type StockVariantView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useLocationPick } from '../hooks/use-locations';
import { FIRST_MOVE_FORM, heldWordsOf, type MoveForm, moveBodyOf, optionsToFill } from '../model/move-form';
import { useStockList } from '../queries';
import { Problem } from './atoms';
import type { ItemDialogProps } from './dialog-props';
import { LoadError, LoadingRows } from './list-states';
import { LocationPickField } from './location-pick';

interface UnitsFieldProps {
  readonly labelId: string;
  readonly count: number | undefined;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function UnitsField({ labelId, count, value, onChange }: UnitsFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <TextField
      inputMode="numeric"
      autoComplete="off"
      dir="ltr"
      className="min-h-11"
      label={i18n._(labelId, { count: count ?? 0 })}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

function HeldUnits({ item }: Pick<MoveFieldsProps, 'item'>): ReactNode {
  const { i18n } = useLingui();
  const words = heldWordsOf(item);
  return words !== null && <p className="text-muted-foreground text-sm">{i18n._(words.id, words.values)}</p>;
}

interface MoveFieldsProps {
  readonly item: StockVariantView;
  readonly options: readonly StockVariantView[];
  readonly form: MoveForm;
  readonly onChange: (change: Partial<MoveForm>) => void;
}

function MoveFields({ item, options, form, onChange }: MoveFieldsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <>
      <SelectField
        label={i18n._('inventory.move-to')}
        value={form.toVariantId}
        choices={options.map(({ variantId, name }) => ({ value: variantId, label: isolateName(name) }))}
        onChange={(toVariantId) => {
          onChange({ toVariantId });
        }}
      />
      <UnitsField
        labelId="inventory.move-units"
        count={item.onHand}
        value={form.units}
        onChange={(units) => {
          onChange({ units });
        }}
      />
      <HeldUnits item={item} />
      {(item.damaged ?? 0) > 0 && (
        <UnitsField
          labelId="inventory.move-damaged"
          count={item.damaged}
          value={form.damaged}
          onChange={(damaged) => {
            onChange({ damaged });
          }}
        />
      )}
    </>
  );
}

function useOptionsOf({ scope, item }: Pick<ItemDialogProps, 'scope' | 'item'>) {
  const params = scope === null ? null : { storeIds: scope.storeId, productId: item.productId };
  const { data, error, refetch } = useStockList(scope, params);
  const variants = data?.items.flatMap((product) => product.variants);
  return {
    options: variants === undefined ? undefined : optionsToFill(variants, item),
    error: data === undefined ? error : null,
    retry: (): void => void refetch(),
  };
}

function useMove({ scope, held, item, onClose }: ItemDialogProps) {
  const [form, setForm] = useState(FIRST_MOVE_FORM);
  const [isInvalid, setIsInvalid] = useState(false);
  const places = useLocationPick(scope, held);
  const write = useItemWrite(scope, 'inventory.moved-to-option', onClose);
  const keyOf = useRequestKey();
  const submit = (): void => {
    const body = moveBodyOf(form, places.location);
    setIsInvalid(body === null);
    if (body === null) return;
    write.save({ path: routeOf(INVENTORY_ROUTES.moveToOption, item.id), body, idempotencyKey: keyOf(body) });
  };
  const change = (changed: Partial<MoveForm>): void => {
    setForm({ ...form, ...changed });
  };
  return { ...write, form, change, isInvalid, places, submit };
}

interface MoveBodyProps {
  readonly item: StockVariantView;
  readonly offered: ReturnType<typeof useOptionsOf>;
  readonly move: ReturnType<typeof useMove>;
}

function MoveBody({ item, offered, move }: MoveBodyProps): ReactNode {
  const { i18n } = useLingui();
  const { options, error, retry } = offered;
  if (error !== null) return <LoadError error={error} onRetry={retry} />;
  if (options === undefined) return <LoadingRows />;
  if (options.length === 0) return <p className="text-sm">{i18n._('inventory.move-nowhere')}</p>;
  return (
    <div className="grid gap-4">
      <LocationPickField {...move.places} />
      <MoveFields item={item} options={options} form={move.form} onChange={move.change} />
      {move.isInvalid && <ErrorText>{i18n._('inventory.move-invalid')}</ErrorText>}
      <Problem error={move.error} />
    </div>
  );
}

export function MoveToOptionDialog(props: ItemDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { item, onClose } = props;
  const offered = useOptionsOf(props);
  const move = useMove(props);
  const pending = move.isSaving || move.places.isUnready;
  const submit = { label: i18n._('inventory.move'), pending, onSubmit: move.submit };
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={i18n._('inventory.move-title', { name: isolateName(item.name) })}
      description={i18n._('inventory.move-body')}
      closeLabel={i18n._('inventory.cancel')}
      {...(offered.options === undefined || offered.options.length === 0 ? {} : { submit })}
      onClose={onClose}
    >
      <MoveBody item={item} offered={offered} move={move} />
    </Modal>
  );
}
