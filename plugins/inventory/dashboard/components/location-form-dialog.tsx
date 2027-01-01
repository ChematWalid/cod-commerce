import { Modal, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { isolateName, LOCATION_ROUTES, type LocationView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { routeOf } from '../api';
import { DIALOG_TEST_ID } from '../constants';
import { useItemWrite } from '../hooks/use-item-write';
import { useRequestKey } from '../hooks/use-request-key';
import { emptyForm, formOf, locationBodyOf, locationChangeOf, locationProblemsOf } from '../model/locations';
import { Problem } from './atoms';
import { LocationFields } from './location-fields';

interface LocationFormDialogProps {
  readonly scope: StoreScope | null;
  readonly location: LocationView | null;
  readonly onClose: () => void;
}

function useSubmit({ scope, location, onClose }: LocationFormDialogProps) {
  const [form, setForm] = useState(() => (location === null ? emptyForm() : formOf(location)));
  const [problems, setProblems] = useState<ReturnType<typeof locationProblemsOf>>({});
  const savedId = location === null ? 'inventory.location-added' : 'inventory.location-saved';
  const { save, isSaving, error } = useItemWrite(scope, savedId, onClose);
  const keyOf = useRequestKey();
  const submit = (): void => {
    setProblems(locationProblemsOf(form));
    const body = locationBodyOf(form);
    if (body === null) return;
    if (location === null) {
      save({ path: LOCATION_ROUTES.all, body, idempotencyKey: keyOf(body) });
      return;
    }
    const change = locationChangeOf(location, form);
    if (change === null) onClose();
    else save({ path: routeOf(LOCATION_ROUTES.one, location.id), method: 'PATCH', body: change });
  };
  return { form, setForm, problems, submit, isSaving, error };
}

export function LocationFormDialog(props: LocationFormDialogProps): ReactNode {
  const { i18n } = useLingui();
  const { location, onClose } = props;
  const { form, setForm, problems, submit, isSaving, error } = useSubmit(props);
  return (
    <Modal
      testId={DIALOG_TEST_ID}
      title={
        location === null
          ? i18n._('inventory.location-add')
          : i18n._('inventory.location-edit-of', { name: isolateName(location.name) })
      }
      description={i18n._('inventory.location-form-body')}
      closeLabel={i18n._('inventory.cancel')}
      submit={{ label: i18n._('inventory.save'), pending: isSaving, onSubmit: submit }}
      onClose={onClose}
    >
      <LocationFields
        form={form}
        problems={problems}
        onChange={(change) => {
          setForm({ ...form, ...change });
        }}
      />
      <Problem error={error} />
    </Modal>
  );
}
