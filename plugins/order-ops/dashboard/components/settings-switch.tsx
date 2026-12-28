import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useIsMutating } from '@tanstack/react-query';
import { ORDER_SETTINGS_QUERY_KEY } from '../constants';
import type { OrderSettingsDto } from '../dto';
import { useSettingsWrite } from '../hooks/use-settings-write';
import { saveOrderSettings } from '../queries';
import { SwitchField } from './form-fields';

interface SettingsSwitchProps {
  readonly scope: StoreScope | null;
  readonly field: 'requireCancelReason' | 'useLabelStatuses';
  /** The saved switches; the switch waits, disabled, until they are read. */
  readonly settings: OrderSettingsDto | undefined;
  readonly canEdit: boolean;
  readonly labelId: string;
  readonly hintId: string;
  readonly testId: string;
}

/** One of the business's two order switches; a flip saves the whole settings row at once. */
export function SettingsSwitch({ scope, field, settings, canEdit, labelId, hintId, testId }: SettingsSwitchProps) {
  const { i18n } = useLingui();
  const save = useSettingsWrite({
    write: (input: OrderSettingsDto) => saveOrderSettings(scope, input),
    doneId: 'order-ops.settings-saved',
    mutationKey: ORDER_SETTINGS_QUERY_KEY,
  });
  // Each flip sends the whole row: while one saves, the other switch waits so it never sends a stale copy.
  const saving = useIsMutating({ mutationKey: ORDER_SETTINGS_QUERY_KEY }) > 0;
  const checked = save.isPending ? save.variables[field] : (settings?.[field] ?? false);
  return (
    <SwitchField
      label={i18n._(labelId)}
      hint={i18n._(hintId)}
      checked={checked}
      disabled={!canEdit || settings === undefined || saving}
      testId={testId}
      onChange={(on) => {
        if (settings !== undefined) save.mutate({ ...settings, [field]: on });
      }}
    />
  );
}
