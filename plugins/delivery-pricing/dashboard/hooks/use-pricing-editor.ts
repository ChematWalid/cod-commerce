import {
  type StoreScope,
  storePathFor,
  type SwitchableStoreView,
  useHeldPermissions,
} from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from '@vendure/dashboard';
import { useState } from 'react';
import { CREATE_PRICING_KEY, EDIT_PRICING_KEY, pricingPathOf } from '../constants';
import type { FeeGroupDto } from '../dto';
import { type LoadedPricing, sameForm, versionToSend } from '../model/price-tools';
import { type PricingForm, pricingFormOf } from '../model/pricing-form';
import { useCarriers } from './use-carriers';
import { failureMessageIdOf, usePricingSave } from './use-pricing-writes';

export interface PricingEditorProps {
  readonly store: SwitchableStoreView;
  readonly scope: StoreScope | null;
  /** The option as loaded, or null for a new one. */
  readonly group: FeeGroupDto | null;
  readonly initial: PricingForm;
  /** Reads the option again, or throws; a new option has nothing to read. */
  readonly onRead?: () => Promise<FeeGroupDto | null | undefined>;
}

/** The form with its refused fields, and the version of the option it was read from. */
function usePricingFormState({ group, initial }: PricingEditorProps) {
  const [form, setForm] = useState(initial);
  // The form as last saved or written by a bulk tool: a server-side tool works on these prices, not unsaved edits.
  const [saved, setSaved] = useState<LoadedPricing>({ form: initial, updatedAt: group?.updatedAt });
  const [errors, setErrors] = useState<ReadonlySet<string>>(new Set());
  const startFrom = (option: FeeGroupDto): void => {
    const next = pricingFormOf(option);
    setForm(next);
    setSaved({ form: next, updatedAt: option.updatedAt });
    setErrors(new Set());
  };
  return { form, setForm, saved, errors, setErrors, startFrom, unsaved: !sameForm(form, saved.form) };
}

/** Reads the option again and hands it to `onWritten`, unless what was typed stays; false when the read failed. */
function useOptionRead(onRead: PricingEditorProps['onRead'], onWritten: (option: FeeGroupDto) => void) {
  const { i18n } = useLingui();
  return async (keepTyped: boolean): Promise<boolean> => {
    try {
      const option = await onRead?.();
      if (option && !keepTyped) onWritten(option);
      toast.success(i18n._('delivery-pricing.reloaded'));
      return true;
    } catch (error: unknown) {
      toast.error(i18n._(failureMessageIdOf(error)));
      return false;
    }
  };
}

/** The pricing editor: its form, the save and the reload; a new option moves to its own page once created. */
export function usePricingEditor(props: PricingEditorProps) {
  const { store, scope, group, onRead } = props;
  const navigate = useNavigate();
  const held = useHeldPermissions(scope);
  const { form, setForm, saved, errors, setErrors, startFrom, unsaved } = usePricingFormState(props);
  const save = usePricingSave({
    scope,
    groupId: group?.id ?? null,
    expectedUpdatedAt: versionToSend(saved, group),
    onErrors: setErrors,
    onSaved: (written) => {
      if (group === null) void navigate({ to: storePathFor(pricingPathOf(written.id), store.id) });
      else startFrom(written);
    },
  });
  /** The form as a bulk tool or a reload left it on the server: an earlier refused save no longer matters. */
  const onWritten = (written: FeeGroupDto): void => {
    startFrom(written);
    save.reset();
  };
  const read = useOptionRead(onRead, onWritten);
  return {
    form,
    setForm,
    onChange: (change: Partial<PricingForm>): void => {
      setForm((current) => ({ ...current, ...change }));
    },
    errors,
    save,
    canSave: held.has(group === null ? CREATE_PRICING_KEY : EDIT_PRICING_KEY),
    carriers: useCarriers(held),
    unsaved,
    onWritten,
    /** Brings the current prices; what was typed is dropped. */
    reload: () => read(false),
    /** The same, but wilaya prices typed and not saved yet stay. */
    reloadKeepingTyped: () => read(unsaved),
  };
}
