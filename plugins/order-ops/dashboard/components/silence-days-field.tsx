import { type StoreScope, TapButton, TextField } from '@cod/plugin-merchant-shell/shell-api';
import { CARRIER_SILENCE_DAYS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useIsMutating } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ORDER_SETTINGS_QUERY_KEY, SILENCE_DAYS_TEST_ID } from '../constants';
import type { OrderSettingsDto } from '../dto';
import { useSettingsWrite } from '../hooks/use-settings-write';
import { silenceDaysOf } from '../model/silence-days';
import { saveOrderSettings } from '../queries';

interface SilenceDaysFieldProps {
  readonly scope: StoreScope | null;
  readonly settings: OrderSettingsDto;
  readonly canEdit: boolean;
}

function useSilenceDays({ scope, settings }: SilenceDaysFieldProps) {
  const [text, setText] = useState(settings.carrierSilenceDays?.toString() ?? '');
  const save = useSettingsWrite({
    write: (input: OrderSettingsDto) => saveOrderSettings(scope, input),
    doneId: 'order-ops.settings-saved',
    mutationKey: ORDER_SETTINGS_QUERY_KEY,
  });
  const isSaving = useIsMutating({ mutationKey: ORDER_SETTINGS_QUERY_KEY }) > 0;
  return { text, setText, save, isSaving, days: silenceDaysOf(text) };
}

export function SilenceDaysField(props: SilenceDaysFieldProps): ReactNode {
  const { settings, canEdit } = props;
  const { i18n } = useLingui();
  const { text, setText, save, isSaving, days } = useSilenceDays(props);
  const { default: usual, min, max } = CARRIER_SILENCE_DAYS;
  const isWrong = days === undefined;
  return (
    <form
      className="grid max-w-md justify-items-start gap-3"
      data-testid={SILENCE_DAYS_TEST_ID}
      onSubmit={(event) => {
        event.preventDefault();
        if (days !== undefined) save.mutate({ ...settings, carrierSilenceDays: days });
      }}
    >
      <TextField
        label={i18n._('order-ops.silence-days')}
        hint={i18n._('order-ops.silence-days-hint', { usual, min, max })}
        errorId={isWrong ? 'order-ops.silence-days-wrong' : undefined}
        inputMode="numeric"
        className="min-h-11"
        placeholder={String(usual)}
        disabled={!canEdit}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {canEdit && (
        <TapButton type="submit" disabled={isWrong || isSaving || days === settings.carrierSilenceDays}>
          {i18n._('order-ops.silence-days-save')}
        </TapButton>
      )}
    </form>
  );
}
