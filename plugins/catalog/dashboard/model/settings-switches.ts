import type { EditorForm } from './editor-form';
import { isPackForm } from './editor-pack';
import { soldOutSwitchOf, type SwitchState } from './sold-out-view';

type SwitchKey = 'isFragile' | 'allowParcelOpening' | 'soldOut' | 'allowOutOfStockOrders' | 'quantityEnabled';

interface SwitchLabel {
  readonly key: SwitchKey;
  readonly labelId: string;
}

export type SettingsSwitch = SwitchLabel & SwitchState;

const SWITCHES: readonly SwitchLabel[] = [
  { key: 'isFragile', labelId: 'catalog.editor-fragile' },
  { key: 'allowParcelOpening', labelId: 'catalog.editor-parcel-opening' },
  { key: 'soldOut', labelId: 'catalog.editor-sold-out' },
  { key: 'allowOutOfStockOrders', labelId: 'catalog.editor-out-of-stock-orders' },
  { key: 'quantityEnabled', labelId: 'catalog.editor-quantity-rules' },
];

const isOffered = (form: EditorForm, key: SwitchKey): boolean => key !== 'allowOutOfStockOrders' || !isPackForm(form);

const stateOf = (form: EditorForm, key: SwitchKey): SwitchState =>
  key === 'soldOut' ? soldOutSwitchOf(form) : { checked: form.settings[key], locked: false, hintId: null };

export const settingsSwitchesOf = (form: EditorForm): readonly SettingsSwitch[] =>
  SWITCHES.filter(({ key }) => isOffered(form, key)).map((label) => ({ ...label, ...stateOf(form, label.key) }));
