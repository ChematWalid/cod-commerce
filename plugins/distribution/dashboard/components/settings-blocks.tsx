import type { useLingui } from '@lingui/react';
import { PageBlock } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { SettingsForm } from '../model/settings-form';
import type { SettingsDraft } from '../hooks/use-settings-draft';
import { HoursField } from './hours-field';
import { ModeField } from './mode-field';
import { ReclaimFields } from './reclaim-fields';
import { LoadError, LoadingRows } from './states';

type I18n = ReturnType<typeof useLingui>['i18n'];

/** What the settings blocks need: the draft, whether it is read-only, and why it could not be read, if so. */
export interface SettingsBlocksInput {
  readonly draft: SettingsDraft;
  readonly disabled: boolean;
  /** The settings could not be read, for a reason other than the stored row being invalid. */
  readonly failure: { readonly error: unknown; readonly retry: () => void } | null;
}

type Loaded = SettingsDraft & { readonly form: SettingsForm };

const isLoaded = (draft: SettingsDraft): draft is Loaded => draft.form !== null;

type BodyProps = Pick<SettingsBlocksInput, 'draft' | 'disabled'>;

function ModeBody({ draft, disabled }: BodyProps): ReactNode {
  if (!isLoaded(draft)) return <LoadingRows />;
  return (
    <ModeField
      mode={draft.form.mode}
      disabled={disabled}
      onChange={(mode) => {
        draft.change({ mode });
      }}
    />
  );
}

function ReclaimBody({ draft, disabled }: BodyProps): ReactNode {
  if (!isLoaded(draft)) return <LoadingRows />;
  return <ReclaimFields form={draft.form} errors={draft.errors} disabled={disabled} onChange={draft.change} />;
}

function HoursBody({ draft, disabled }: BodyProps): ReactNode {
  if (!isLoaded(draft)) return <LoadingRows />;
  return <HoursField form={draft.form} errors={draft.errors} disabled={disabled} onChange={draft.change} />;
}

interface BlockSpec {
  readonly id: string;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly body: ReactNode;
}

const block = (i18n: I18n, { id, titleId, descriptionId, body }: BlockSpec): ReactNode => (
  <PageBlock key={id} column="main" blockId={id} title={i18n._(titleId)} description={i18n._(descriptionId)}>
    {body}
  </PageBlock>
);

/**
 * The settings blocks as real `PageBlock` elements (the layout sorts its direct children into columns, so a block
 * cannot hide inside a component): how orders are handed out, when they are taken back, the working hours.
 */
export function settingsBlocks(i18n: I18n, { draft, disabled, failure }: SettingsBlocksInput): ReactNode[] {
  if (failure !== null) {
    return [
      <PageBlock key="distribution-settings-error" column="main" blockId="distribution-settings-error">
        <LoadError error={failure.error} onRetry={failure.retry} />
      </PageBlock>,
    ];
  }
  const props = { draft, disabled };
  return [
    block(i18n, {
      id: 'distribution-mode',
      titleId: 'distribution.mode-title',
      descriptionId: 'distribution.mode-description',
      body: <ModeBody {...props} />,
    }),
    block(i18n, {
      id: 'distribution-reclaim',
      titleId: 'distribution.reclaim-title',
      descriptionId: 'distribution.reclaim-description',
      body: <ReclaimBody {...props} />,
    }),
    block(i18n, {
      id: 'distribution-hours',
      titleId: 'distribution.hours-title',
      descriptionId: 'distribution.hours-description',
      body: <HoursBody {...props} />,
    }),
  ];
}
