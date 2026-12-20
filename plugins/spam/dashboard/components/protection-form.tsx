import type { StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { SPAM_PROTECTION_LEVELS, type SpamLevel, type SpamSettingsInput } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button, Input, Label, RadioGroup, RadioGroupItem, Switch } from '@vendure/dashboard';
import { type ReactNode, useId, useState } from 'react';
import { RADIO_TARGET, SETTINGS_LEVEL_TEST_ID, SETTINGS_SAVE_TEST_ID, SWITCH_TARGET } from '../constants';
import { useSaveSpamSettings, useSpamSettings } from '../settings-queries';
import { LoadError, LoadingRows } from './list-states';

/** Each level's name and what it does, so the choice explains itself (D4505). */
const LEVEL_MESSAGE_IDS: Readonly<Record<SpamLevel, { readonly label: string; readonly hint: string }>> = {
  off: { label: 'spam.level-off', hint: 'spam.level-off-hint' },
  standard: { label: 'spam.level-standard', hint: 'spam.level-standard-hint' },
  strict: { label: 'spam.level-strict', hint: 'spam.level-strict-hint' },
};

const isLevel = (value: string): value is SpamLevel => (SPAM_PROTECTION_LEVELS as readonly string[]).includes(value);

type Change = (change: Partial<SpamSettingsInput>) => void;

function LevelChoice({ level, onChange }: { readonly level: SpamLevel; readonly onChange: Change }): ReactNode {
  const { i18n } = useLingui();
  const baseId = useId();
  return (
    <fieldset className="grid gap-2" data-testid={SETTINGS_LEVEL_TEST_ID}>
      <legend className="mb-1 text-sm font-medium">{i18n._('spam.level-legend')}</legend>
      <RadioGroup
        value={level}
        onValueChange={(next: string) => {
          if (isLevel(next)) onChange({ level: next });
        }}
      >
        {SPAM_PROTECTION_LEVELS.map((value) => (
          <div key={value} className="flex items-start gap-2">
            <RadioGroupItem
              id={`${baseId}-${value}`}
              className={RADIO_TARGET}
              value={value}
              aria-describedby={`${baseId}-${value}-hint`}
            />
            <div className="grid gap-0.5 pt-0.5">
              <Label htmlFor={`${baseId}-${value}`}>{i18n._(LEVEL_MESSAGE_IDS[value].label)}</Label>
              <p id={`${baseId}-${value}-hint`} className="text-muted-foreground text-xs">
                {i18n._(LEVEL_MESSAGE_IDS[value].hint)}
              </p>
            </div>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  );
}

/** The daily summary: on or off, and its local time. */
function DailySummary({ draft, onChange }: { readonly draft: SpamSettingsInput; readonly onChange: Change }) {
  const { i18n } = useLingui();
  const switchId = useId();
  const timeId = useId();
  return (
    <div className="grid gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <Label htmlFor={switchId}>{i18n._('spam.summary-label')}</Label>
          <p className="text-muted-foreground text-xs">{i18n._('spam.summary-hint')}</p>
        </div>
        <Switch
          id={switchId}
          className={`shrink-0 ${SWITCH_TARGET}`}
          checked={draft.summaryEnabled}
          onCheckedChange={(summaryEnabled) => {
            onChange({ summaryEnabled });
          }}
        />
      </div>
      <div className="grid w-full gap-1 sm:w-48">
        <Label htmlFor={timeId}>{i18n._('spam.summary-time')}</Label>
        <Input
          id={timeId}
          type="time"
          required
          disabled={!draft.summaryEnabled}
          value={draft.summaryTime}
          onChange={(event) => {
            onChange({ summaryTime: event.target.value });
          }}
        />
      </div>
    </div>
  );
}

/** The form once the saved settings are known; Save stays off until something changed. */
function SettingsForm({ saved, scope }: { readonly saved: SpamSettingsInput; readonly scope: StoreScope }) {
  const { i18n } = useLingui();
  const [draft, setDraft] = useState(saved);
  const save = useSaveSpamSettings(scope);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const change: Change = (next) => {
    setDraft((current) => ({ ...current, ...next }));
  };
  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate(draft);
      }}
    >
      <LevelChoice level={draft.level} onChange={change} />
      <DailySummary draft={draft} onChange={change} />
      <div>
        <Button type="submit" data-testid={SETTINGS_SAVE_TEST_ID} disabled={!changed || save.isPending}>
          {i18n._('spam.save')}
        </Button>
      </div>
    </form>
  );
}

/** The store's protection level and daily summary, with their loading and error states. */
export function ProtectionForm({ scope }: { readonly scope: StoreScope | null }): ReactNode {
  const settings = useSpamSettings(scope);
  if (settings.isError) return <LoadError error={settings.error} onRetry={() => void settings.refetch()} />;
  if (scope === null || !settings.isSuccess) return <LoadingRows />;
  // Keyed by the saved answer, so a save or a store switch starts the draft afresh.
  return <SettingsForm key={JSON.stringify(settings.data)} saved={settings.data} scope={scope} />;
}
