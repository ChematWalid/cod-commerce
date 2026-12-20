import type { AssignmentSettings } from '@cod/shared';
import { useState } from 'react';
import { errorsOf, formOfSettings, type FormErrors, type SettingsForm } from '../model/settings-form';

const NO_ERRORS: FormErrors = { days: [] };

/** What the settings blocks edit: the draft, its messages and whether it differs from what is saved. */
export interface SettingsDraft {
  readonly form: SettingsForm | null;
  readonly errors: FormErrors;
  readonly changed: boolean;
  readonly change: (change: Partial<SettingsForm>) => void;
  readonly discard: () => void;
}

/**
 * The draft of the settings form over `saved` (`undefined` while unknown). A new saved answer, after a save or a
 * refetch, starts the draft afresh. `forceChanged` keeps Save on for settings that must be replaced (the stored row
 * no longer parses), so the first save writes the shown form.
 */
export function useSettingsDraft(saved: AssignmentSettings | undefined, forceChanged: boolean): SettingsDraft {
  const savedKey = JSON.stringify(saved);
  const fresh = (): SettingsForm | null => (saved === undefined ? null : formOfSettings(saved));
  const [state, setState] = useState({ key: savedKey, form: fresh() });
  // The sanctioned way to reset state when its source changes: set it while rendering, not in an effect.
  if (state.key !== savedKey) setState({ key: savedKey, form: fresh() });
  const form = state.key === savedKey ? state.form : fresh();
  const base = fresh();
  return {
    form,
    errors: form === null ? NO_ERRORS : errorsOf(form),
    changed: form !== null && (forceChanged || JSON.stringify(form) !== JSON.stringify(base)),
    change: (change) => {
      setState((current) => (current.form === null ? current : { ...current, form: { ...current.form, ...change } }));
    },
    discard: () => {
      setState({ key: savedKey, form: fresh() });
    },
  };
}
