import { useLingui } from '@lingui/react';
import { PageBlock } from '@vendure/dashboard';
import type { ReactNode } from 'react';
import type { SettingsForm } from '../model/settings-form';
import type { SettingsDraft } from '../hooks/use-settings-draft';
import { HoursField } from './hours-field';
import { ModeField } from './mode-field';
import { ReclaimFields } from './reclaim-fields';
import { LoadError, LoadingRows } from './states';

interface SettingsSectionProps {
  readonly draft: SettingsDraft;
  readonly disabled: boolean;
  /** The settings could not be read, for a reason other than the stored row being invalid. */
  readonly failure: { readonly error: unknown; readonly retry: () => void } | null;
}

function Block(props: {
  readonly id: string;
  readonly titleId: string;
  readonly descriptionId: string;
  readonly children: ReactNode;
}) {
  const { i18n } = useLingui();
  return (
    <PageBlock column="main" blockId={props.id} title={i18n._(props.titleId)} description={i18n._(props.descriptionId)}>
      {props.children}
    </PageBlock>
  );
}

type Loaded = SettingsDraft & { readonly form: SettingsForm };

const isLoaded = (draft: SettingsDraft): draft is Loaded => draft.form !== null;

function ModeBlock({ draft, disabled }: Omit<SettingsSectionProps, 'failure'>): ReactNode {
  return (
    <Block id="distribution-mode" titleId="distribution.mode-title" descriptionId="distribution.mode-description">
      {isLoaded(draft) ? (
        <ModeField
          mode={draft.form.mode}
          disabled={disabled}
          onChange={(mode) => {
            draft.change({ mode });
          }}
        />
      ) : (
        <LoadingRows />
      )}
    </Block>
  );
}

function ReclaimBlock({ draft, disabled }: Omit<SettingsSectionProps, 'failure'>): ReactNode {
  return (
    <Block
      id="distribution-reclaim"
      titleId="distribution.reclaim-title"
      descriptionId="distribution.reclaim-description"
    >
      {isLoaded(draft) ? (
        <ReclaimFields form={draft.form} errors={draft.errors} disabled={disabled} onChange={draft.change} />
      ) : (
        <LoadingRows />
      )}
    </Block>
  );
}

function HoursBlock({ draft, disabled }: Omit<SettingsSectionProps, 'failure'>): ReactNode {
  return (
    <Block id="distribution-hours" titleId="distribution.hours-title" descriptionId="distribution.hours-description">
      {isLoaded(draft) ? (
        <HoursField form={draft.form} errors={draft.errors} disabled={disabled} onChange={draft.change} />
      ) : (
        <LoadingRows />
      )}
    </Block>
  );
}

/** The three blocks one draft feeds: how orders are handed out, when they are taken back, the working hours. */
export function SettingsSection({ draft, disabled, failure }: SettingsSectionProps): ReactNode {
  if (failure !== null) {
    return (
      <PageBlock column="main" blockId="distribution-settings-error">
        <LoadError error={failure.error} onRetry={failure.retry} />
      </PageBlock>
    );
  }
  return (
    <>
      <ModeBlock draft={draft} disabled={disabled} />
      <ReclaimBlock draft={draft} disabled={disabled} />
      <HoursBlock draft={draft} disabled={disabled} />
    </>
  );
}
