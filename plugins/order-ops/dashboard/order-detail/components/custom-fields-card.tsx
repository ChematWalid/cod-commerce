import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { Button, Input, Label, NativeSelect, NativeSelectOption } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { ORDER_MISSING_FIELDS_TEST_ID } from '../constants';
import type { CustomFieldDefinitionDto, OrderDetailDto } from '../dto';
import { useOrderWrite } from '../hooks/use-order-write';
import {
  activeFieldsOf,
  fieldLabelOf,
  changedValuesOf,
  missingLabelsOf,
  numberFieldsValid,
} from '../model/custom-fields';
import { useCustomFieldDefinitions } from '../queries';
import { setOrderCustomFields } from '../writes';
import { CardError, CardSkeleton, SwitchingNotice } from './states';

interface ControlProps {
  readonly field: CustomFieldDefinitionDto;
  readonly id: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}

/** A choice field is a select over its options, any other kind a text box (numbers on a numeric keypad). */
function FieldControl({ field, id, value, disabled, onChange }: ControlProps): ReactNode {
  const { i18n } = useLingui();
  if (field.kind !== 'choice') {
    return (
      <Input
        id={id}
        className="min-h-11"
        inputMode={field.kind === 'number' ? 'decimal' : 'text'}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    );
  }
  return (
    <NativeSelect
      id={id}
      className="min-h-11 w-full"
      value={value}
      disabled={disabled}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    >
      <NativeSelectOption value="">{i18n._('order-ops.detail-field-none')}</NativeSelectOption>
      {(field.options ?? []).map((option) => (
        <NativeSelectOption key={option} value={option}>
          {option}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function FieldInput(props: Omit<ControlProps, 'id'>): ReactNode {
  const { i18n } = useLingui();
  const id = useId();
  const { field } = props;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {fieldLabelOf(field, i18n.locale)}
        {field.required && (
          <span className="text-muted-foreground ms-1 text-xs">{i18n._('order-ops.detail-field-required')}</span>
        )}
      </Label>
      <FieldControl id={id} {...props} />
    </div>
  );
}

interface FieldsFormProps {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
  readonly fields: readonly CustomFieldDefinitionDto[];
}

function useFieldsForm({ order, scope, fields }: FieldsFormProps) {
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
  const stored = order.customFields.values;
  const [invalid, setInvalid] = useState(false);
  const save = useOrderWrite({
    write: (values: Readonly<Record<string, string | number>>) => setOrderCustomFields(scope, order.id, values),
    doneId: 'order-ops.detail-fields-saved',
    onDone: () => {
      setTyped({});
    },
  });
  const changes = changedValuesOf(fields, stored, typed);
  const submit = (): void => {
    const valid = numberFieldsValid(fields, typed);
    setInvalid(!valid);
    if (!valid) return;
    save.mutate(changes);
  };
  return {
    textOf: (key: string): string => typed[key] ?? String(stored[key] ?? ''),
    invalid,
    hasChanges: Object.keys(changes).length > 0,
    pending: save.isPending,
    submit,
    set: (key: string, value: string): void => {
      setTyped({ ...typed, [key]: value });
    },
  };
}

function SaveFields({ pending, disabled }: { readonly pending: boolean; readonly disabled: boolean }): ReactNode {
  const { i18n } = useLingui();
  return (
    <div>
      <Button type="submit" className="min-h-11" disabled={disabled} aria-busy={pending}>
        {i18n._('order-ops.save')}
      </Button>
    </div>
  );
}

function FieldsForm(props: FieldsFormProps): ReactNode {
  const { i18n } = useLingui();
  const form = useFieldsForm(props);
  const canEdit = props.order.allowedActions.includes('edit');
  return (
    <form
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        form.submit();
      }}
    >
      {props.fields.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          value={form.textOf(field.key)}
          disabled={!canEdit || form.pending}
          onChange={(value) => {
            form.set(field.key, value);
          }}
        />
      ))}
      {form.invalid && (
        <p role="alert" className="text-destructive text-sm">
          {i18n._('order-ops.detail-error-number')}
        </p>
      )}
      {canEdit && <SaveFields pending={form.pending} disabled={form.pending || !form.hasChanges} />}
    </form>
  );
}

/** Names the required fields the order still lacks, as the server counted them. */
function MissingNotice({ labels }: { readonly labels: readonly string[] }): ReactNode {
  const { i18n } = useLingui();
  if (labels.length === 0) return null;
  return (
    <p
      role="status"
      data-testid={ORDER_MISSING_FIELDS_TEST_ID}
      className="border-warning bg-warning/10 rounded-md border-s-4 p-3 text-sm"
    >
      {i18n._('order-ops.detail-fields-missing')} <bdi>{labels.join(', ')}</bdi>
    </p>
  );
}

/** The business's own order fields with this order's values; a notice names the required ones still empty. */
export function CustomFieldsCard({
  order,
  scope,
}: {
  readonly order: OrderDetailDto;
  readonly scope: StoreScope | null;
}): ReactNode {
  const { i18n } = useLingui();
  const definitions = useCustomFieldDefinitions(scope);
  if (scope === null) return <SwitchingNotice />;
  if (definitions.isError && definitions.data === undefined) {
    return (
      <CardError
        onRetry={() => {
          void definitions.refetch();
        }}
      />
    );
  }
  if (definitions.data === undefined) return <CardSkeleton rows={2} />;
  const missing = missingLabelsOf(definitions.data, order.customFields.missingFields, i18n.locale);
  return (
    <div className="grid gap-4">
      <MissingNotice labels={missing} />
      <FieldsForm order={order} scope={scope} fields={activeFieldsOf(definitions.data)} />
    </div>
  );
}
